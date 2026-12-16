"""Blender -b --factory-startup --python-exit-code 1 -P Drive/model/convert.py -- path/to/car.zip"""

from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from io import BytesIO
import json
import struct
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

out = Path(__file__).resolve().parents[1] / "public" / "BMW.glb"
out.parent.mkdir(exist_ok=True)
workspace = TemporaryDirectory()
tmp = Path(workspace.name)
bpy.ops.wm.read_factory_settings(use_empty=True)
with ZipFile(sys.argv[sys.argv.index("--") + 1]) as archive:
    with ZipFile(BytesIO(archive.read("source/BMW_E46.zip"))) as car:
        obj = tmp / "BMW_E46.obj"
        obj.write_text(car.read("BMW_E46.obj").decode().replace("mtllib BMW_E46.mtl", ""))
    for channel in ["Base_Color", "Metallic", "Roughness", "Normal_OpenGL", "Opacity"]:
        (tmp / f"{channel}.png").write_bytes(
            archive.read("textures/Standard_00FD5B_" + channel + ".png")
        )

bpy.ops.wm.obj_import(filepath=str(obj), use_split_objects=False)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.separate(type="LOOSE")
bpy.ops.object.mode_set(mode="OBJECT")
parts = sorted(bpy.context.scene.objects, key=lambda o: o.name)
assert len(parts) == 34
wheels = {18: "RL", 19: "RR", 20: "FL", 21: "FR"}
centers = {i: (Vector(parts[i].bound_box[0]) + Vector(parts[i].bound_box[6])) / 2 for i in wheels}
assert all(len(parts[i].data.vertices) == 1537 for i in wheels)
origin = sum(centers.values(), Vector()) / 4
origin.z = min(parts[i].bound_box[0][2] for i in wheels)
scale = 2.725 / (centers[18].y - centers[20].y)
# Source faces -Y in Blender. Rotate to +Y so glTF exports the nose toward -Z.
transform = Matrix.Diagonal((-scale, -scale, scale, 1)) @ Matrix.Translation(-origin)
groups = {}
for i, o in enumerate(parts):
    name = wheels.get(i, "TailLamps" if i in (28, 33) else "Glass" if i >= 22 else "Body")
    groups.setdefault(name, []).append(o)
    pivot = transform @ centers[i] if i in wheels else Vector()
    o.data.transform(Matrix.Translation(-pivot) @ transform)
    o.location = pivot
    o.data.materials.clear()


def read(name, size):
    im = bpy.data.images.load(str(tmp / (name + ".png")))
    im.colorspace_settings.name = "Non-Color"
    im.scale(size, size)
    values = np.empty(size * size * 4, dtype=np.float32)
    im.pixels.foreach_get(values)
    bpy.data.images.remove(im)
    return values.reshape(-1, 4)


def pack(name, values, size, space="Non-Color"):
    im = bpy.data.images.new(name, size, size, alpha=False)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(values.ravel())
    im.filepath_raw = str(tmp / (name + ".png"))
    im.file_format = "PNG"
    im.save()
    im.colorspace_settings.name = space
    return im


color = pack("Paint", read("Base_Color", 2048), 2048, "sRGB")
mr = read("Roughness", 1024)
mr[:, 2] = read("Metallic", 1024)[:, 0]
mr[:, 0] = 1
surface = pack("Surface", mr, 1024)
normal = pack("Detail", read("Normal_OpenGL", 2048), 2048)
opacity = read("Opacity", 1024)[:, 0]
window_alpha = float(np.median(opacity[opacity < 0.8]))


def material(name):
    mat = bpy.data.materials.new(name)
    nodes = mat.node_tree.nodes
    link = mat.node_tree.links.new
    bs = nodes.get("Principled BSDF")

    def texture(im):
        node = nodes.new("ShaderNodeTexImage")
        node.image = im
        return node.outputs[0]

    link(texture(color), bs.inputs["Base Color"])
    normals = nodes.new("ShaderNodeNormalMap")
    link(texture(normal), normals.inputs[1])
    link(normals.outputs[0], bs.inputs["Normal"])
    if name == "Body":
        split = nodes.new("ShaderNodeSeparateColor")
        link(texture(surface), split.inputs[0])
        link(split.outputs[1], bs.inputs["Roughness"])
        link(split.outputs[2], bs.inputs["Metallic"])
    else:
        mat.surface_render_method = "BLENDED"
        bs.inputs["Alpha"].default_value = window_alpha
        bs.inputs["Roughness"].default_value = 0.21
        if name == "TailLamps":
            bs.inputs["Emission Color"].default_value = (1, 0.004, 0, 1)
            bs.inputs["Emission Strength"].default_value = 0.14
    return mat


body = material("Body")
for name, objects in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = objects[0]
    for o in objects:
        o.select_set(True)
    if len(objects) > 1:
        bpy.ops.object.join()
    target = objects[0]
    target.name = target.data.name = name
    target.data.materials.append(material(name) if name in ("Glass", "TailLamps") else body)
    assert target.data.has_custom_normals and target.data.uv_layers
bpy.ops.export_scene.gltf(
    filepath=str(tmp / "BMW.glb"),
    export_format="GLB",
    export_tangents=True,
    export_animations=False,
    export_materials="EXPORT",
    export_image_format="AUTO",
)
data = (tmp / "BMW.glb").read_bytes()
doc = json.loads(data[20 : 20 + struct.unpack_from("<I", data, 12)[0]])
nodes = {n["name"]: n for n in doc["nodes"]}
assert set(nodes) == set(groups)
for name in wheels.values():
    node = nodes[name]
    assert "rotation" not in node and "scale" not in node
    x, y, z = node["translation"]
    assert abs(x - (-0.737 if name[1] == "L" else 0.737)) < 0.001 and abs(y - 0.3195) < 0.001
    assert abs(z - (-1.3625 if name[0] == "F" else 1.3625)) < 0.0001
assert len(doc["images"]) == 3 and all("bufferView" in im for im in doc["images"])
out.write_bytes(data)
print(out, len(data), "bytes")

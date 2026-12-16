"""Blender -b Vaidotai.blend --python-exit-code 1 -P Drive/model/roadside.py"""
from pathlib import Path
import bpy
import numpy as np

bpy.ops.object.select_all(action="DESELECT")
trunks = []
for obj in list(bpy.context.scene.objects):
    if obj.name in ("Masts, gantries and brackets", "Catenary masts", "Plinths"):
        obj.select_set(True)
    if obj.name.startswith("Tree canopy"):
        vertices = np.empty(len(obj.data.vertices) * 3, np.float32)
        obj.data.vertices.foreach_get("co", vertices)
        # Each tree starts with three vertical quads and one crown quad.
        trunks.append(vertices.reshape(-1, 16, 3)[:, :2].mean(axis=1))

base = np.vstack(trunks)
offsets = np.array([(x, y, z) for z in (-0.3, 5.5) for x,y in
                    [(-.18,-.18),(.18,-.18),(.18,.18),(-.18,.18)]])
points = (base[:,None,:]+offsets).reshape(-1,3)
sides = np.array([[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])
faces = (sides[None,:,:] + (np.arange(len(base))*8)[:,None,None]).reshape(-1,4)
mesh = bpy.data.meshes.new("Trunks")
mesh.from_pydata(points.tolist(), [], faces.tolist())
mesh.update()
obj = bpy.data.objects.new("Trunks",mesh)
bpy.context.scene.collection.objects.link(obj)
obj.select_set(True)
print('Tree count',len(base))
bpy.ops.export_scene.gltf(
    filepath=str(Path(__file__).resolve().parents[1] / 'public/Roadside.glb'),
    export_format='GLB', use_selection=True, export_materials='NONE',
    export_normals=False,export_texcoords=False,export_animations=False)

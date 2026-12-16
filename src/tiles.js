import { Box3, BufferGeometry, Mesh, Sphere, Vector3 } from 'three'

// Continuous strips in the Blender export run the length of the tile. Give
// each section its own culling bounds while sharing the original vertex data.
export function splitLongMeshes(scene) {
  const strips = []
  scene.traverse((m) => {
    if (
      m.isMesh &&
      /^(A19_green|Concrete_sleepers|Rail_posts|Pave_|Thermoplastic|Folded_rail|Earthworks)/.test(
        m.name,
      )
    )
      strips.push(m)
  })
  const point = new Vector3()
  for (const mesh of strips) {
    const source = mesh.geometry
    const p = source.attributes.position
    const index = source.index.array
    const cells = new Map()
    for (let i = 0; i < index.length; i += 3) {
      point.fromBufferAttribute(p, index[i])
      const k = Math.floor(point.x / 136) * 64 + Math.floor(point.z / 136)
      if (!cells.has(k)) cells.set(k, { bounds: new Box3(), indices: [] })
      const cell = cells.get(k)
      for (let j = i; j < i + 3; j++) {
        cell.indices.push(index[j])
        cell.bounds.expandByPoint(point.fromBufferAttribute(p, index[j]))
      }
    }
    for (const { bounds, indices } of cells.values()) {
      const geometry = new BufferGeometry()
      for (const [name, attr] of Object.entries(source.attributes))
        geometry.setAttribute(name, attr)
      geometry.setIndex(indices)
      geometry.boundingBox = bounds
      geometry.boundingSphere = bounds.getBoundingSphere(new Sphere())
      const section = new Mesh(geometry, mesh.material)
      section.name = mesh.name
      section.applyMatrix4(mesh.matrix)
      mesh.parent.add(section)
    }
    mesh.removeFromParent()
  }
}

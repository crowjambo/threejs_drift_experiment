import * as T from 'three'

function spruce(random) {
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 1024
  const ctx = c.getContext('2d')
  function stroke(x, y, u, v, size, color) {
    ctx.strokeStyle = color
    ctx.lineWidth = size
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.stroke()
  }
  for (let y = 1018; y > 4; y -= 6) {
    stroke(192, y + 6, 192, y - 1, 2 + 0.012 * y, '#0b1021')
  }
  for (let i = 0; i < 194; i++) {
    const y = 865 - i * 4.4
    const radius = Math.pow(y / 870, 0.78) * 173
    const span = (i % 2 === 0 ? -1 : 1) * radius * (0.37 + 0.63 * random())
    const slope = 0.28 + 0.49 * random()
    const shade = random()
    const base = shade < 0.3 ? '#0a1021' : '#0f172a'
    const glint = shade < 0.65 ? '#14203a' : '#203251'
    for (let j = 0; j < 55; j++) {
      const t = j / 55
      const x = 192 + span * t
      const height = y + Math.abs(span) * t * (slope - 0.32 * t)
      const droop = (4 + radius * 0.24) * (1 - 0.55 * t) * random()
      stroke(
        x,
        height,
        x + span * 0.082,
        height + droop,
        3 + droop * 0.16,
        base,
      )
      stroke(x, height, x + span * 0.053, height - droop * 0.22, 1.8, glint)
    }
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function conifers(scene, map, random) {
  // Source/forest.py emits three vertical quads and one crown per tree.
  const positions = []
  map.traverse((m) => {
    if (!m.isMesh || !m.name.startsWith('Tree_canopy')) return
    const p = m.geometry.attributes.position
    for (let i = 0; i < p.count; i += 16) {
      if (random() > 0.48) continue
      const foot = new T.Vector3().fromBufferAttribute(p, i)
      foot.lerp(new T.Vector3().fromBufferAttribute(p, i + 1), 0.5)
      const height = (p.getY(i + 2) - foot.y) * (1.25 + 0.63 * random())
      const width = Math.min(9, height * (0.265 + 0.135 * random()))
      const tree = new T.Matrix4().makeRotationY(random() * Math.PI)
      tree.scale(new T.Vector3(width, height, width))
      tree.setPosition(foot).premultiply(m.matrixWorld)
      positions.push(tree)
    }
  })
  const geometry = new T.PlaneGeometry(1, 1)
  geometry.translate(0, 0.5, 0)
  const material = new T.MeshBasicMaterial({
    map: spruce(random),
    side: T.DoubleSide,
    alphaTest: 0.32,
    toneMapped: false,
  })
  const trees = new T.InstancedMesh(geometry, material, positions.length * 3)
  const turn = new T.Matrix4().makeRotationY(Math.PI / 3)
  for (let i = 0; i < positions.length; i++) {
    const matrix = positions[i]
    for (let j = 0; j < 3; j++) {
      trees.setMatrixAt(3 * i + j, matrix)
      matrix.multiply(turn)
    }
  }
  scene.add(trees)
}

export function storm(scene, map) {
  let seed = 1031
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  conifers(scene, map, random)
  const drops = new Float32Array(5400 * 6)
  for (let i = 0; i < drops.length; i += 6) {
    for (let j = 0; j < 3; j++) drops[i + j] = drops[i + 3 + j] = random()
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(drops, 3))
  const time = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      varying float strength;
      void main() {
        vec3 size = vec3(46.,16.,46.);
        vec3 velocity = vec3(1.55,-19.-position.x*7.,-.8);
        vec3 d = mod(position*size + velocity*time-cameraPosition,size)-.5*size;
        float endPoint = float(gl_VertexID%2);
        float dist = length(d);
        strength = (.07+.22*position.z) * (.2+.8*endPoint)
          * smoothstep(2.,5.,dist) * (1.-smoothstep(15.,23.,dist));
        vec3 world = cameraPosition+d+velocity*(endPoint-.5)*(.022+.02*position.y);
        gl_Position = projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      varying float strength;
      void main() { gl_FragColor=vec4(.59,.72,1.,strength); }`,
  })
  const rain = new T.LineSegments(geometry, material)
  rain.frustumCulled = false
  rain.renderOrder = 5
  scene.add(rain)
  return (pos, dir, elapsed) => {
    time.value += elapsed
  }
}

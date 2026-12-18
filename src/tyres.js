import * as T from 'three'

const markCount = 2048
const puffCount = 144
const { smoothstep } = T.MathUtils

function texture(smoke) {
  const size = 128
  const pixels = new Uint8Array(size * size * 4).fill(255)
  function noise(x, y) {
    const hash = (a, b) =>
      Math.abs(Math.sin(a * 41.7 + b * 97.1) * 4357.458) % 1
    const a = Math.floor(x),
      b = Math.floor(y),
      u = smoothstep(x - a, 0, 1),
      v = smoothstep(y - b, 0, 1)
    return (
      (1 - v) * ((1 - u) * hash(a, b) + u * hash(a + 1, b)) +
      v * ((1 - u) * hash(a, b + 1) + u * hash(a + 1, b + 1))
    )
  }
  for (let i = 0; i < size * size; i++) {
    const u = ((i % size) + 0.5) / size,
      v = (Math.floor(i / size) + 0.5) / size
    const x = smoke ? 0.64 * u : u
    const y = smoke ? 0.64 * v : v
    const f =
      0.5 * noise(7 * x, 7 * y) +
      0.28 * noise(15 * x, 15 * y) +
      0.15 * noise(31 * x, 31 * y) +
      0.07 * noise(69 * x, 69 * y)
    if (smoke) {
      const radius = Math.hypot(u - 0.5, v - 0.5)
      const contour = 0.36 - radius + 0.33 * (f - 0.5)
      const shade = f + 0.45 * contour
      const tone = shade > 0.62 ? 222 : shade > 0.47 ? 145 : 85
      pixels.fill(tone, i * 4, i * 4 + 3)
      pixels[i * 4 + 3] =
        255 *
        smoothstep(contour, -0.015, 0.005) *
        (1 - smoothstep(radius, 0.46, 0.5))
    } else {
      const tread =
        (1 - smoothstep(Math.abs(u - 0.5), 0.34, 0.5)) *
        (0.74 + 0.26 * noise(48 * u, 0))
      pixels[i * 4 + 3] = 255 * tread * (0.66 + 0.34 * f)
    }
  }
  const map = new T.DataTexture(pixels, size, size)
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

function quads(scene, count, smoke) {
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(
    new Float32Array(count * 12),
    3,
  ).setUsage(T.DynamicDrawUsage)
  const color = new T.BufferAttribute(new Float32Array(count * 16), 4).setUsage(
    T.DynamicDrawUsage,
  )
  const uv = new T.BufferAttribute(new Float32Array(count * 8), 2)
  const index = new Uint16Array(count * 6)
  for (let i = 0; i < count; i++) {
    const a = i * 4
    index.set([a, a + 1, a + 2, a, a + 2, a + 3], i * 6)
    uv.array.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8)
  }
  geometry.setIndex(new T.BufferAttribute(index, 1))
  geometry.setAttribute('position', position)
  geometry.setAttribute('color', color)
  geometry.setAttribute('uv', uv)
  const material = new T.MeshBasicMaterial({
    map: texture(smoke),
    color: smoke ? 0xffffff : 0x15151a,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    side: smoke ? T.FrontSide : T.DoubleSide,
    polygonOffset: !smoke,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const height = smoke
    ? new T.BufferAttribute(new Float32Array(count * 4), 1).setUsage(
        T.DynamicDrawUsage,
      )
    : null
  if (smoke) {
    // Measure against each puff's original contact plane so smoke crosses a banked deck cleanly.
    geometry.setAttribute('altitude', height)
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'attribute float altitude; varying float heightAboveRoad;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nheightAboveRoad = altitude;',
        )
      shader.fragmentShader =
        'varying float heightAboveRoad;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.a *= smoothstep(0.0, 0.17, heightAboveRoad);',
        )
    }
  }
  material.forceSinglePass = true
  const mesh = new T.Mesh(geometry, material)
  mesh.name = smoke ? 'Tyre smoke' : 'Skid marks'
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = smoke ? 3 : 1
  scene.add(mesh)
  function show(n) {
    mesh.visible = n > 0
    geometry.setDrawRange(0, n * 6)
    position.needsUpdate = color.needsUpdate = true
    if (height) height.needsUpdate = true
  }
  return { position, color, show, height }
}

export function createTyres(scene, sim) {
  const rubber = quads(scene, markCount, false)
  const mist = quads(scene, puffCount, true)
  const contacts = Array.from({ length: 4 }, () => ({
    last: new T.Vector3(),
    edge: new T.Vector3(),
    active: false,
    alpha: 0,
    lastStamp: -1,
    carry: 0,
  }))
  const puffs = Array.from({ length: puffCount }, () => ({
    point: new T.Vector3(),
    speed: new T.Vector3(),
    plane: new T.Plane(),
    age: 0,
    life: 0,
    turn: 0,
    phase: 0,
    opacity: 0,
    size: 0,
  }))
  const point = new T.Vector3(),
    normal = new T.Vector3(),
    edge = new T.Vector3()
  const right = new T.Vector3(),
    up = new T.Vector3()
  const measure = { smoke: 0, marks: 0 }
  let stamp = 0,
    next = 0,
    seed = 41,
    dirty = false
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function mark(c, alpha) {
    const dist = c.last.distanceTo(point)
    if (c.active && dist < 0.095) return
    if (c.active && dist < 1) {
      edge.subVectors(point, c.last).cross(normal).setLength(0.112)
      if (!c.alpha) c.edge.copy(edge)
      if (edge.dot(c.edge) < 0) edge.negate()
      const start = 4 * stamp
      for (let j = 0; j < 4; j++) {
        const end = j >= 2
        const base = end ? point : c.last,
          side = end ? edge : c.edge
        const k = j === 0 || j === 3 ? -1 : 1
        rubber.position.setXYZ(
          start + j,
          base.x + k * side.x,
          base.y + k * side.y,
          base.z + k * side.z,
        )
        rubber.color.setXYZW(start + j, 1, 1, 1, end ? alpha : c.alpha)
      }
      c.lastStamp = start
      stamp = (stamp + 1) % markCount
      measure.marks = Math.min(markCount, measure.marks + 1)
      c.edge.copy(edge)
      dirty = true
    } else {
      c.lastStamp = -1
      alpha = 0
    }
    c.alpha = alpha
    c.last.copy(point)
    c.active = true
  }
  function emit(intensity) {
    const p = puffs[next]
    next = (next + 1) % puffCount
    p.point.copy(point).addScaledVector(normal, 0.12)
    p.plane.setFromNormalAndCoplanarPoint(normal, point)
    p.speed.set(random() - 0.5, 0.33 + random() * 0.38, random() - 0.5)
    p.age = 0
    p.life = 1.05 + random() * 0.83
    p.phase = random() * Math.PI * 2
    p.turn = (random() - 0.5) * 2
    p.opacity = intensity * (0.65 + random() * 0.32)
    p.size = 0.82 + random() * 0.51
  }
  function step(dt) {
    for (const p of puffs) {
      if (p.age >= p.life) continue
      p.age += dt
      p.point.addScaledVector(p.speed, dt)
    }
    for (let i = 0; i < 4; i++) {
      const c = contacts[i]
      const slip = sim.slip[i]
      if (slip < 0.09 || sim.loose[i] || !sim.car.wheelIsInContact(i)) {
        if (c.active && c.lastStamp >= 0) {
          rubber.color.setW(c.lastStamp + 2, 0)
          rubber.color.setW(c.lastStamp + 3, 0)
          dirty = true
        }
        c.active = false
        c.carry = 0
        continue
      }
      sim.car.wheelContactPoint(i, point)
      sim.car.wheelContactNormal(i, normal)
      point.addScaledVector(normal, 0.008)
      mark(c, smoothstep(slip, 0.09, 0.75) * (i < 2 ? 0.35 : 0.6))
      if (i < 2) continue
      const strength = smoothstep(slip, 0.16, 0.88)
      c.carry += dt * strength * 33
      if (c.carry >= 1) {
        c.carry--
        emit(strength)
      }
    }
  }
  function draw(camera) {
    if (dirty) rubber.show(measure.marks)
    dirty = false
    right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    let n = 0
    for (const p of puffs) {
      if (p.age >= p.life) continue
      const t = p.age / p.life
      const size = p.size * (0.21 + Math.sqrt(t) * 1.12)
      const phase = p.phase + p.turn * t
      const a = size * Math.cos(phase),
        b = size * Math.sin(phase)
      const opacity =
        p.opacity *
        smoothstep(t, 0, 0.07) *
        (1 - smoothstep(t, 0.12, 1)) *
        smoothstep(p.point.distanceToSquared(camera.position), 4, 26)
      for (let j = 0; j < 4; j++) {
        const u = j === 0 || j === 3 ? -1 : 1,
          v = j < 2 ? -1 : 1
        const x = u * a - v * b,
          y = (u * b + v * a) * 0.69
        point.copy(p.point).addScaledVector(right, x).addScaledVector(up, y)
        mist.position.setXYZ(4 * n + j, point.x, point.y, point.z)
        mist.height.setX(4 * n + j, p.plane.distanceToPoint(point))
        mist.color.setXYZW(4 * n + j, 0.63, 0.78, 1.18, opacity)
      }
      n++
    }
    if (n || measure.smoke) mist.show(n)
    measure.smoke = n
  }
  function reset() {
    for (const p of puffs) p.life = 0
    for (const c of contacts) {
      c.active = false
      c.carry = 0
    }
    next = stamp = measure.smoke = measure.marks = 0
    seed = 41
    rubber.show(0)
    mist.show(0)
    dirty = false
  }
  return { step, draw, reset, stats: () => measure }
}

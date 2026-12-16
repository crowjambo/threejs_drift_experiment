import { createTyres } from './tyres.js'
import { splitLongMeshes } from './tiles.js'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { ride, mount, radius } from './drive.js'

function atmosphere(scene, renderer) {
  scene.fog = new T.FogExp2(0xd0e0e9, 0.0038)
  const sky = new T.Mesh(
    new T.SphereGeometry(640, 36, 22),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 dir;
 void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 dir;
 float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 void main(){
 vec3 n=normalize(dir);float h=max(0.,n.y);
 vec3 c=mix(vec3(.81,1.06,1.37),vec3(.05,.202,.55),pow(clamp(h*2.15,0.,1.),.49));
 vec2 uv=n.xz/max(h,.025)*vec2(1.45,1.58);
 float f=.52*noise(uv)+.27*noise(uv*2.35)+.14*noise(uv*5.2)+.07*noise(uv*13.);
 c=mix(c,vec3(1.8,1.85,1.88),.62*smoothstep(.57,.82,f)*smoothstep(.07,.3,h));
 float sun=max(0.,dot(n,normalize(vec3(46.,52.,13.))));
 c+=vec3(1.,.85,.61)*(.4*pow(sun,8.)+.7*pow(sun,100.)+9.*pow(sun,3400.));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    }),
  )
  scene.add(sky)
  const room = new RoomEnvironment()
  const pmrem = new T.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(room, 0.05).texture
  scene.environmentIntensity = 0.38
  room.dispose()
  pmrem.dispose()
  scene.add(new T.HemisphereLight(0xbddcff, 0xe2caa0, 1.03))
  const sun = new T.DirectionalLight(0xfff1de, 3.27)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, {
    left: -33,
    right: 33,
    bottom: -33,
    top: 33,
    near: 0.5,
    far: 132,
  })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.024
  sun.shadow.bias = -0.00015
  sun.shadow.radius = 1.6
  scene.add(sun, sun.target)
  const lightOffset = new T.Vector3(46, 52, 13)
  return (pos, dir) => {
    sky.position.copy(pos)
    sun.target.position.copy(pos).addScaledVector(dir, 12)
    sun.position.copy(sun.target.position).add(lightOffset)
  }
}

function contact() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')
  ctx.filter = 'blur(8px)'
  ctx.fillStyle = 'rgba(12,9,7,.82)'
  ctx.fillRect(22, 22, 84, 212)
  const s = new T.Mesh(
    new T.PlaneGeometry(2.62, 5.25),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  s.rotation.x = -Math.PI / 2
  return s
}

export function createView(map, bmw, sim) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  })
  document.body.prepend(renderer.domElement)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(51, 1, 0.09, 820)
  function resize() {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(
      Math.min(
        1.5,
        devicePixelRatio,
        Math.sqrt(2350000 / (innerWidth * innerHeight)),
      ),
    )
    renderer.setSize(innerWidth, innerHeight, false)
  }
  resize()
  window.addEventListener('resize', resize)
  const lights = atmosphere(scene, renderer)
  map.updateMatrixWorld(true)
  splitLongMeshes(map)
  scene.add(map)
  const root = new T.Group()
  root.add(bmw)
  scene.add(root)
  bmw.position.y = -ride
  const wheels = ['FL', 'FR', 'RL', 'RR'].map((n) => bmw.getObjectByName(n))
  const alloys = wheels.map((wheel) =>
    wheel.getObjectByName('Alloy_' + wheel.name),
  )
  const wheelOffsets = wheels.map((wheel) => wheel.position.y - radius)
  const glass = bmw.getObjectByName('Glass').material
  glass.roughness = 0.12
  glass.envMapIntensity = 1.45
  const brake = bmw.getObjectByName('TailLamps').material
  brake.emissive.setHex(0xff0800)
  const shadow = contact()
  root.add(shadow)
  const plants = new Map()
  for (const obj of [map, bmw])
    obj.traverse((m) => {
      if (!m.isMesh) return
      const mat = m.material
      m.castShadow =
        !/Thermoplastic|Verges|Sand|Pave|Earthworks|Ballast|Rail_formation/.test(
          m.name,
        )
      m.receiveShadow = true
      if (
        /Concrete_sleepers|Folded_rail|Contact_wires|Rail_webs|Delineator|Reflector/.test(
          m.name,
        )
      )
        m.castShadow = false
      if (mat.map) mat.map.anisotropy = 4
      if (mat.name.includes('Woodland')) {
        if (!plants.has(mat))
          plants.set(
            mat,
            new T.MeshLambertMaterial({
              map: mat.map,
              vertexColors: true,
              side: T.DoubleSide,
              alphaTest: 0.43,
              emissiveMap: mat.map,
              emissive: 0x878787,
              shadowSide: T.DoubleSide,
            }),
          )
        m.material = plants.get(mat)
        m.material.map.anisotropy = 1
      }
      if (m.name.includes('Thermoplastic')) {
        mat.polygonOffset = true
        mat.polygonOffsetFactor = -1
        mat.polygonOffsetUnits = -1
      }
    })
  const { body, car, world } = sim
  const capture = new T.WebGLCubeRenderTarget(128, { type: T.HalfFloatType })
  const probe = new T.CubeCamera(0.35, 600, capture)
  probe.position.copy(sim.body.translation())
  probe.position.y += 1
  root.visible = false
  lights(probe.position, new T.Vector3(0, 0, -1))
  probe.update(renderer, scene)
  root.visible = true
  bmw.traverse((o) => {
    if (!o.isMesh) return
    o.material.envMap = capture.texture
    o.material.envMapIntensity = 0.79
  })
  glass.metalness = 0.45
  const dir = new T.Vector3(),
    look = new T.Vector3(),
    camDir = new T.Vector3(),
    delta = new T.Vector3()
  const origin = new T.Vector3(),
    offset = new T.Vector3()
  const ray = new R.Ray(origin, delta)
  const tyres = createTyres(scene, sim)
  const travel = new T.Vector3()
  let distance = 6.7
  let cameraYaw = 0,
    height = 0
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  const vertical = new T.Vector3(0, 1, 0)
  function draw(elapsed, keys, snap = false) {
    const pos = root.position.copy(body.translation())
    root.quaternion.copy(body.rotation())
    const speed = sim.velocity()
    let compression = 0,
      ground = 0
    wheels.forEach((wheel, i) => {
      const l = car.wheelSuspensionLength(i)
      wheel.position.y = ride + mount - l + wheelOffsets[i]
      wheel.rotation.y = car.wheelSteering(i)
      // Spin below the fixed camber joint. The left axles point along -X.
      alloys[i].rotation.x = Math.sign(wheel.position.x) * sim.rotation[i]
      compression += l / 4
      if (car.wheelIsInContact(i)) ground++
    })
    shadow.visible = ground >= 3
    shadow.position.set(0, mount - compression - 0.293, 0.085)
    brake.emissiveIntensity = sim.braking ? 1.4 : 0.07
    dir.set(0, 0, -1).applyQuaternion(root.quaternion)
    const pitch = dir.y
    dir.y = 0
    dir.normalize()
    travel.copy(body.linvel())
    travel.y = 0
    const magnitude = travel.length()
    const heading = Math.atan2(-dir.x, -dir.z)
    const motion = Math.atan2(-travel.x, -travel.z)
    const follow =
      T.MathUtils.smoothstep(magnitude, 1.4, 5.5) *
      (0.88 * T.MathUtils.smoothstep(speed, -0.8, 1))
    const target =
      heading + T.MathUtils.clamp(wrap(motion - heading), -1.42, 1.42) * follow
    if (snap) cameraYaw = heading
    cameraYaw +=
      wrap(target - cameraYaw) *
      (1 -
        Math.exp(-elapsed * (6.8 - 3.6 * Math.max(sim.slip[2], sim.slip[3]))))
    camDir.set(0, 0, -1).applyAxisAngle(vertical, cameraYaw)
    const t = Math.min(1, magnitude / 31)
    const back = T.MathUtils.clamp(-speed / 5, 0, 1)
    const length = 6.66 + 0.22 * t + back * 1.35
    offset.copy(camDir).multiplyScalar(-length)
    const lift =
      1.02 +
      0.14 * t +
      0.69 * back -
      T.MathUtils.clamp(pitch * 2.7, -0.22, 0.19)
    height = snap ? lift : T.MathUtils.damp(height, lift, 7, elapsed)
    offset.y = height
    origin.copy(pos)
    origin.y += 0.77
    delta.copy(offset).normalize()
    const hit = world.castRay(
      ray,
      offset.length(),
      true,
      R.QueryFilterFlags.ONLY_FIXED,
    )
    const available = hit
      ? Math.max(1.15, hit.timeOfImpact - 0.24)
      : offset.length()
    distance = snap ? available : Math.min(available, distance + elapsed * 5)
    camera.position.copy(origin).addScaledVector(delta, distance)
    look.copy(pos).addScaledVector(camDir, 4.55).addScaledVector(dir, 0.72)
    look.y += 0.36 + T.MathUtils.clamp(pitch * 3, -0.17, 0.22)
    camera.lookAt(look)
    camera.fov = Math.max(49, Math.min(78, 61 / camera.aspect)) + 1.6 * t
    camera.updateProjectionMatrix()
    lights(pos, camDir)
    tyres.draw(camera)
    renderer.render(scene, camera)
  }
  return { draw, renderer, wheels, alloys, tyres, camera }
}

import * as T from 'three'

// Source/structures.py and details.py export one six-face box per lens.
function lenses(mesh) {
  const { position } = mesh.geometry.attributes
  const centres = []
  const vertex = new T.Vector3()
  for (let i = 0; i < position.count; i += 24) {
    const box = new T.Box3()
    for (let j = 0; j < 24; j++)
      box.expandByPoint(vertex.fromBufferAttribute(position, i + j))
    centres.push(box.getCenter(new T.Vector3()).applyMatrix4(mesh.matrixWorld))
  }
  return centres
}

function lampAtlas(map) {
  const lamps = map.getObjectByName('Lamp_glass')
  const markers = map.getObjectByName('Red_delineators')
  lamps.material = new T.MeshBasicMaterial({
    color: 0xffe6af,
    toneMapped: false,
  })
  markers.material = new T.MeshBasicMaterial({
    color: 0xffac38,
    toneMapped: false,
  })
  const poles = lenses(lamps)
  const studs = lenses(markers)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2048
  const ctx = canvas.getContext('2d')
  ctx.globalCompositeOperation = 'lighter'
  function bake(centres, radius, colour) {
    for (const { x, z } of centres) {
      const u = 2 * x + 1024,
        v = 2 * z + 1024
      const light = ctx.createRadialGradient(u, v, 0, u, v, radius)
      light.addColorStop(0, colour)
      light.addColorStop(1, 'black')
      ctx.fillStyle = light
      ctx.fillRect(u - radius, v - radius, radius * 2, radius * 2)
    }
  }
  bake(poles, 40, 'red')
  bake(studs, 3, 'lime')
  const atlas = new T.CanvasTexture(canvas)
  atlas.flipY = false
  const geometry = new T.BufferGeometry().setFromPoints([...poles, ...studs])
  geometry.setAttribute(
    'marker',
    new T.Float32BufferAttribute(
      new Float32Array(poles.length + studs.length).fill(1, poles.length),
      1,
    ),
  )
  const halos = new T.Points(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
      attribute float marker;
      varying float strength;
      void main(){
        vec4 p = viewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * p;
        gl_Position.z -= .04;
        gl_PointSize = clamp(mix(3200.,820.,marker)/-p.z,6.,220.);
        strength = 1.-smoothstep(48.,mix(245.,116.,marker),-p.z);
      }`,
      fragmentShader: `
      varying float strength;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        float d=length(uv);
        float glow=exp(-9.*d)+.5*exp(-length(uv*vec2(9.,100.)));
        gl_FragColor=vec4(1.,.58,.16,glow*strength);
      }`,
    }),
  )
  map.add(halos)
  return atlas
}

const wetSurface = `
  vec2 rel = street.xz-vehicle.xy;
  float fwd = dot(rel,vehicle.zw);
  vec2 lateral = vec2(vehicle.w,-vehicle.z);
  float side = abs(dot(rel,lateral));
  vec3 eye = normalize(cameraPosition - street);
  float grazing = pow(1.-abs(eye.y),3.);
  vec2 ray = eye.xz / max(.001,length(eye.xz));
  vec2 across = vec2(ray.y,-ray.x);
  float grit = clamp(diffuseColor.g*5.,.25,1.45);
  vec3 surfaceNormal = inverseTransformDirection(normal,viewMatrix);
  float ripples = surfaceNormal.x + surfaceNormal.z;
  float ripple = clamp(ripples,-.3,.3);
  float streak = clamp(grit*grit + ripple*2.,.08,1.8);
  vec2 lightUV = street.xz/1024.+.5;
  vec2 lights = texture2D(streetLights,lightUV).rg;
  // Sample reflected lights along the view ray, disturbed by the asphalt normal.
  vec2 mirror = (ray+ripple*.14*across)/max(.17,abs(eye.y));
  float amber = texture2D(streetLights,lightUV-mirror*.855/1024.).g;
  float pool = texture2D(streetLights,lightUV-mirror*8./1024.).r;
  float beam = (1.-smoothstep(8.,38.,fwd))*smoothstep(2.,4.,fwd)
    *(1.-smoothstep(.35,1.3,abs(side-.72)/max(.45,.14*fwd)));
  vec2 tail = rel+2.25*vehicle.zw;
  vec2 front = rel-2.04*vehicle.zw;
  float rearGlint = 0., frontGlint = 0.;
  for(int i=-1;i<=1;i+=2){
    vec2 rt = tail + float(i)*.59*lateral;
    vec2 ft = front + float(i)*.53*lateral;
    float rearDist = dot(rt,ray), frontDist = dot(ft,ray);
    float rearWidth = abs(dot(rt,across)+ripple*.29);
    float frontWidth = abs(dot(ft,across)+ripple*.25);
    rearGlint += smoothstep(-.4,.15,rearDist)*exp(-max(0.,rearDist)*.52-6.*rearWidth);
    frontGlint += smoothstep(-.4,.15,frontDist)*exp(-max(0.,frontDist)*.31-6.*frontWidth);
  }
  float sameDeck = 1.-smoothstep(1.3,3.8,abs(street.y-carY));
  vec3 carLight = vec3(.16,.27,.54)*beam*grit
    + vec3(.76,.002,.025)*rearGlint*streak*smoothstep(1.8,2.4,-fwd)
    + vec3(.75,1.1,2.)*frontGlint*streak*smoothstep(1.7,2.3,fwd);
  vec3 skyline = vec3(.019,.032,.082)*grazing*(.5+.6*streak);
  vec3 sodium = vec3(.16,.058,.013)*(lights.r*.44*grit
    + streak*(pow(pool,5.) + .88*amber*amber + .42*lights.g));
  outgoingLight = outgoingLight*vec3(.18,.22,.38) + skyline + sodium + carLight*sameDeck;
  #include <opaque_fragment>
`

export function nightRoad(map) {
  const atlas = lampAtlas(map)
  const pose = new T.Vector4()
  const height = { value: 0 }
  const seen = new Set()
  const edge = new T.MeshStandardMaterial({
    color: 0x9caecd,
    metalness: 0.6,
    roughness: 0.27,
    emissive: 0x253358,
  })
  const beam = new T.MeshStandardMaterial({
    color: 0x526286,
    metalness: 0.48,
    roughness: 0.33,
    emissive: 0x101833,
  })
  map.traverse((mesh) => {
    if (mesh.name.startsWith('Folded_rail')) mesh.material = edge
    if (mesh.name.startsWith('W-beam') || mesh.name === 'Reflector_mounts')
      mesh.material = beam
    const mat = mesh.material
    if (!mat || seen.has(mat)) return
    seen.add(mat)
    if (/Meadow|Fern green/.test(mat.name))
      mat.color.multiply(new T.Color(0x719fba))
    if (/Zinc|concrete/i.test(mat.name))
      mat.color.multiply(new T.Color(0xb6dbff))
    if (/Cold plastic|Road signs/.test(mat.name)) {
      mat.emissive.copy(mat.color).multiplyScalar(0.12)
      mat.emissiveMap = mat.map
    }
    if (!/Rolled asphalt/.test(mat.name)) return
    mat.roughness = 0.46
    mat.envMapIntensity = 0.06
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.streetLights = { value: atlas }
      shader.uniforms.vehicle = { value: pose }
      shader.uniforms.carY = height
      shader.vertexShader =
        'varying vec3 street;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n street=(modelMatrix*vec4(position,1.)).xyz;',
        )
      shader.fragmentShader =
        `
        varying vec3 street;
        uniform sampler2D streetLights;
        uniform vec4 vehicle;
        uniform float carY;
      ` +
        shader.fragmentShader.replace('#include <opaque_fragment>', wetSurface)
    }
  })
  return (pos, dir) => {
    height.value = pos.y
    pose.set(pos.x, pos.z, dir.x, dir.z)
  }
}

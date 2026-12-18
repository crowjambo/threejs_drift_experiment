import * as T from 'three'

function windowLettering() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  ctx.font = 'italic 900 42px Arial'
  ctx.fillText('DRIFT', 512, 206)
  ctx.font = 'italic 900 148px Arial'
  ctx.fillText('DriftBimba', 512, 365, 830)
  ctx.font = 'bold 29px Arial'
  ctx.fillText('B U I L D    &    D E S T R O Y', 512, 416)
  for (const x of [72, 952]) {
    for (const y of [177, 461]) {
      ctx.fillRect(x, y, x < 512 ? 64 : -64, 9)
      ctx.fillRect(x, y, 9, y < 256 ? 42 : -42)
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}

// Oblique axes keep the raindrops attached across both horizontal and vertical panels.
const beads = `
  vec2 film = vec2(panel.z+.71*panel.x,panel.y+.37*panel.x)*vec2(34.,25.);
  vec2 cell = floor(film);
  vec3 seed = fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
  seed += dot(seed,seed.yzx+33.33);
  vec3 rnd = fract((seed.xxy+seed.yzz)*seed.zyx);
  vec2 drop = fract(film)-.24-rnd.xy*.52;
  float widthPx = length(fwidth(film));
  float spark = (1.-smoothstep(.043,.085+.23*widthPx,length(drop)));
  spark *= smoothstep(.66,1.,rnd.z)*(1.-smoothstep(.3,.84,widthPx));
`

const paint = `
  // The atlas bakes white vinyl into the blue panels.
  vec3 base = diffuseColor.rgb;
  float blue = smoothstep(.025,.11,base.b - base.r);
  float vinyl = step(.22,base.r) * step(.60,abs(panel.x));
  float flank = step(.58,abs(panel.x))*step(.33,panel.y)*step(panel.y,.94)*step(-1.05,panel.z);
  float enamel = max(blue,max(vinyl,flank));
  vec3 eye = normalize(vViewPosition);
  vec3 n = inverseTransformDirection(normal,viewMatrix);
  vec3 reflected = inverseTransformDirection(reflect(-eye,normal),viewMatrix);
  float edge = 1. - saturate(dot(normal,eye));
  float sky = smoothstep(-.07,.75,n.y);
  float horizon = smoothstep(-.1,.29,reflected.y);
  float edgeBand = exp(-24.*abs(reflected.y-.24));
  float rim = smoothstep(.49,.94,edge);
  vec3 cobalt = mix(vec3(.006,.011,.072),vec3(.023,.078,.405),sky);
  cobalt += vec3(.005,.017,.066)*horizon;
  float door = smoothstep(.56,.78,abs(panel.x)) * (1.-smoothstep(.76,1.18,abs(panel.z)));
  float shoulder = smoothstep(.51,.81,panel.y);
  vec3 shade = mix(vec3(.016,.025,.091),vec3(.014,.028,.114),shoulder);
  cobalt = mix(cobalt*.82,shade + .14*(cobalt-vec3(.012,.029,.141)),door*.97);
  cobalt += vec3(.019,.046,.128)*edgeBand*(1.-.73*door);
  cobalt += vec3(.062,.124,.234)*rim*smoothstep(-.28,.6,n.y);
  cobalt += vec3(.032,.067,.14)*pow(max(0.,dot(reflected,normalize(vec3(.2,.52,.7)))),19.);
  cobalt += min(totalSpecular,vec3(.12))*(1.-flank)*.3;
  cobalt *= 1. - .76*smoothstep(.86,.99,edge);
  ${beads}
  cobalt += vec3(.044,.075,.132)*spark;
  outgoingLight = mix(outgoingLight,cobalt,enamel);
  if (flank > .5 && panel.z < .965 && abs(panel.y-.541) < .022)
    outgoingLight = vec3(.005,.007,.015) + .015*step(.553,panel.y);
  if (flank > .5 && panel.y < .915) {
    float seam = min(abs(panel.z-.105),abs(panel.z+.885));
    seam = min(seam, abs(panel.z - 1.03 + .49*max(.79-panel.y,0.)));
    outgoingLight *= .39+.61*smoothstep(.002,.012,seam);
  }
  float ink = smoothstep(.5,.8,edge);
  float hatch = step(.72,fract((panel.y+panel.z*.41)*74.));
  outgoingLight *= 1.-.18*ink*hatch;
`

const glass = `
  if (panel.z < -1.78) {
    vec2 p = vec2(abs(panel.x),panel.y - .631);
    p.x = min(abs(p.x - .438),abs(p.x - .591)) * .88;
    float ring = 1. - smoothstep(.003,.008,abs(length(p) - .049));
    float projector = exp(-dot(p,p)*1600.);
    float corner = smoothstep(.648,.689,abs(panel.x));
    float glow = .095 + .15*exp(-dot(p,p)*320.);
    outgoingLight = vec3(.56,.78,1.35)*(glow+3.*ring+4.*projector+.55*corner);
  } else if (panel.y > .9) {
    vec3 eye = normalize(vViewPosition);
    float rim = pow(1. - saturate(dot(normal,eye)),3.);
    vec3 reflection = inverseTransformDirection(reflect(-eye,normal),viewMatrix);
    float sky = smoothstep(-.15,.85,reflection.y);
    ${beads}
    outgoingLight = vec3(.006,.009,.023) + vec3(.014,.019,.042)*sky;
    outgoingLight += rim*vec3(.043,.065,.114) + min(totalSpecular,vec3(.12))*.18;
    outgoingLight += vec3(.04,.06,.10)*spark;
    vec2 uv = vec2(.5+panel.x/1.1, .25 + (1.322-panel.y)*2.9);
    float ink = texture2D(lettering,clamp(uv,vec2(0.),vec2(1.))).a;
    if (panel.z > 1.19 && uv.y > .25)
      outgoingLight = mix(outgoingLight,vec3(.72,.83,1.),ink);
  }
`

const lamps = `
  float x = abs(panel.x);
  float lit = smoothstep(.715,.739,panel.y) - smoothstep(.816,.843,panel.y);
  float spread = smoothstep(.43,.5,x)*(1.-smoothstep(.668,.741,x));
  float lens = .5 + .5*cos(275.*panel.y);
  float brake = totalEmissiveRadiance.r;
  float lamp = lit * (.075 + .95*spread) * (.8+.2*lens);
  float bulb = exp(-dot(vec2(x-.578,panel.y-.781),vec2(x-.578,panel.y-.781))*1200.);
  outgoingLight = vec3(.034,.003,.013) + min(totalSpecular,vec3(.11))*.3;
  outgoingLight += vec3(.085,.001,.005)*(1.-smoothstep(.81,.85,panel.y));
  outgoingLight += vec3(1.,.002,.011)*(lamp+.7*bulb)*(1.+brake);
  outgoingLight += vec3(.06,.018,.012)*bulb*(1.+brake);
`

function finish(material, code, lettering) {
  material.customProgramCacheKey = () => material.name
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 panel;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n panel = position;',
      )
    if (lettering) shader.uniforms.lettering = { value: lettering }
    shader.fragmentShader =
      'varying vec3 panel;\nuniform sampler2D lettering;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        code + '\n#include <opaque_fragment>',
      )
  }
}

function halos(bmw) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const falloff = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  falloff.addColorStop(0, '#fff')
  falloff.addColorStop(0.1, '#ffffff9a')
  falloff.addColorStop(0.32, '#ffffff36')
  falloff.addColorStop(0.66, '#ffffff0e')
  falloff.addColorStop(1, '#ffffff00')
  ctx.fillStyle = falloff
  ctx.fillRect(0, 0, 128, 128)
  const map = new T.CanvasTexture(canvas)
  for (const rear of [true, false]) {
    const material = new T.SpriteMaterial({
      map,
      color: rear ? 0xf40019 : 0x93bdff,
      opacity: rear ? 0.39 : 0.93,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    for (const side of [-1, 1]) {
      const glow = new T.Sprite(material)
      glow.position.set(
        side * (rear ? 0.58 : 0.49),
        rear ? 0.65 : 0.54,
        rear ? 2.25 : -2.05,
      )
      glow.scale.set(rear ? 0.69 : 1.86, rear ? 0.46 : 1.55, 1)
      bmw.add(glow)
      if (!rear) {
        const flare = new T.Sprite(material)
        flare.position.copy(glow.position)
        flare.scale.set(2.42, 0.092, 1)
        bmw.add(flare)
      }
    }
  }
}

export function styleKuken(bmw) {
  const body = bmw.getObjectByName('Body').material
  body.normalMap = body.roughnessMap = body.metalnessMap = null
  body.metalness = 0.4
  body.roughness = 0.29
  finish(body, paint)
  finish(bmw.getObjectByName('TailLamps').material, lamps)
  const windows = bmw.getObjectByName('Glass').material
  windows.opacity = 1
  finish(windows, glass, windowLettering())
  bmw.traverse(({ material }) => {
    if (!material) return
    switch (material.name) {
      case 'Cobalt metallic':
        finish(material, paint)
        break
      case 'Ice white':
        material.emissive.setRGB(1.9, 2.6, 3.8)
        break
      case 'Brushed aluminium':
      case 'Diamond cut lip':
        material.emissive.setRGB(0.13, 0.15, 0.2)
        break
      case 'Porcelain':
      case 'Plate ink':
      case 'LT strip':
        finish(
          material,
          `
          if ((panel.z < -2.05 && panel.y < .42 && panel.y > .26) ||
              (panel.z > 2.24 && abs(panel.x) < .27 && panel.y > .55 && panel.y < .72))
            outgoingLight = vec3(.005,.007,.012);
        `,
        )
        break
    }
  })
  halos(bmw)
  bodyKit(bmw)
}

function bodyKit(bmw) {
  const section = new T.Shape()
  section.moveTo(0.89, 2.04)
  section.lineTo(1.005, 2.34)
  section.lineTo(0.974, 2.35)
  section.lineTo(0.885, 2.23)
  section.closePath()
  const profile = new T.ExtrudeGeometry(section, {
    depth: 1.41,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  })
  profile.rotateY(Math.PI / 2)
  profile.rotateX(Math.PI / 2)
  profile.translate(-0.705, 0, 0)
  const p = profile.attributes.position
  for (let i = 0; i < p.count; i++) {
    const bend = p.getX(i) ** 2
    p.setZ(i, p.getZ(i) - 0.16 * bend)
    p.setY(i, p.getY(i) - 0.06 * bend)
  }
  profile.computeVertexNormals()
  const enamel = new T.MeshStandardMaterial({
    color: 0x1558ca,
    emissive: 0x052780,
    roughness: 0.32,
  })
  const spoiler = new T.Mesh(profile, enamel)
  spoiler.castShadow = true
  bmw.add(spoiler)
  const metal = new T.MeshStandardMaterial({
    color: 0xbad2ee,
    metalness: 0.65,
    roughness: 0.36,
    emissive: 0x465678,
  })
  const body = bmw.getObjectByName('Body')
  body.updateWorldMatrix(true, false)
  const handle = new T.SphereGeometry(1, 12, 8)
  const stud = new T.SphereGeometry(0.012, 8, 6)
  for (const side of [-1, 1]) {
    const ray = new T.Raycaster()
    for (const z of [-0.04, 0.82]) {
      const start = bmw.localToWorld(new T.Vector3(side * 1.2, 0.692, z))
      ray.set(start, new T.Vector3(-side, 0, 0))
      const [hit] = ray.intersectObject(body, false)
      if (!hit) continue
      const grip = new T.Mesh(handle, enamel)
      grip.scale.set(0.026, 0.019, 0.084)
      grip.position.copy(bmw.worldToLocal(hit.point))
      bmw.add(grip)
    }
    for (let i = 0; i < 10; i++) {
      const angle = 0.1 + i * 0.3
      const origin = bmw.localToWorld(
        new T.Vector3(
          side * 1.2,
          0.3 + 0.425 * Math.sin(angle),
          1.36 + 0.45 * Math.cos(angle),
        ),
      )
      ray.set(origin, new T.Vector3(-side, 0, 0))
      const [hit] = ray.intersectObject(body, false)
      if (!hit || hit.distance > 0.4) continue
      const rivet = new T.Mesh(stud, metal)
      rivet.position.copy(bmw.worldToLocal(hit.point))
      bmw.add(rivet)
    }
  }
  const stay = new T.CylinderGeometry(0.007, 0.007, 0.148, 8)
  for (const x of [-0.35, 0, 0.35]) {
    const support = new T.Mesh(stay, metal)
    support.rotation.x = 0.55
    support.position.set(x, 0.104, -2.116 + x * x * 0.39)
    bmw.add(support)
  }
}

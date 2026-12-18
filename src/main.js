import { mountTuning } from './tuning.js'
import R from '@dimforge/rapier3d-compat'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createDrive, dt } from './drive.js'
import { createView } from './view.js'

const button = document.querySelector('#restart')
const message = document.querySelector('output')
async function start() {
  const loader = new GLTFLoader()
  const [map, collision, bmw, roadside] = await Promise.all(
    ['Vaidotai', 'Collision', 'E46-Cyber-v3', 'Roadside']
      .map((name) => loader.loadAsync('./' + name + '.glb'))
      .concat(R.init()),
  )
  collision.scene.add(roadside.scene)
  const sim = createDrive(collision.scene)
  const view = createView(map.scene, bmw.scene, sim)
  const updateTuning = mountTuning(sim)
  const keys = new Set()
  let last = 0,
    lag = 0
  function restart() {
    keys.clear()
    sim.reset()
    view.tyres.reset()
    for (let i = 0; i < 80; i++) sim.step(keys)
    lag = 0
    view.draw(0, keys, true)
    last = performance.now()
    button.blur()
  }
  button.onclick = restart
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'Space') e.preventDefault()
    if (/^Key[WASD]$/.test(e.code) || e.code === 'Space') keys.add(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  window.addEventListener('blur', () => keys.clear())
  document.addEventListener('visibilitychange', () => {
    keys.clear()
    last = performance.now()
  })
  restart()
  message.hidden = true
  button.hidden = false
  let paused = false
  function frame(now) {
    const elapsed = Math.max(0, Math.min(0.1, (now - last) / 1000))
    last = now
    if (!paused) lag += elapsed
    while (lag >= dt) {
      sim.step(keys)
      view.tyres.step(dt)
      lag -= dt
    }
    updateTuning()
    view.draw(paused ? 0 : elapsed, keys)
    requestAnimationFrame(frame)
  }
  if (location.search === '?qa') {
    window.__THREE_GAME_TEST_HOOKS__ = {
      setState(state) {
        if (!['restart', 'active-play'].includes(state)) throw new Error(state)
        restart()
        if (state === 'active-play') {
          keys.add('KeyW')
          for (let i = 0; i < 420; i++) sim.step(keys)
          view.draw(1.1, keys)
          keys.clear()
        }
        return { state }
      },
      setPausedForScreenshot(value) {
        paused = value
      },
    }
    window.__THREE_GAME_DIAGNOSTICS__ = {
      get renderer() {
        const { render, memory } = view.renderer.info
        return { ...render, ...memory }
      },
    }
    window.readDrive = () => ({
      pos: sim.body.translation(),
      speed: sim.velocity(),
      steer: sim.steer,
      spin: sim.spin,
      gear: sim.gear,
      rpm: sim.rpm,
      tires: sim.wheels.map(({ load, omega, ratio, angle, abs, spinning }) => ({
        load,
        omega,
        ratio,
        angle,
        abs,
        spinning,
      })),
      slip: [...sim.slip],
      camera: view.camera.position.toArray(),
      effects: view.tyres.stats(),
      wheels: view.wheels.map((w, i) => [
        w.position.y,
        Math.sign(w.position.x) * view.alloys[i].rotation.x,
        w.rotation.y,
      ]),
      contacts: [0, 1, 2, 3].map((i) => sim.car.wheelIsInContact(i)),
      render: { ...view.renderer.info.render },
    })
  }
  requestAnimationFrame(frame)
}
start().catch((e) => {
  console.error(e)
  message.textContent =
    'Could not load the drive. Check the local server and WebGL.'
})

import { assistedTune } from './assistedTune.mjs'
import { defaultTune } from './src/tuning.js'
import R from '@dimforge/rapier3d-compat'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createDrive, dt } from './src/drive.js'
await R.init()
const load = async (file) =>
  (
    await new GLTFLoader().parseAsync(
      new Uint8Array(readFileSync('public/' + file + '.glb')).buffer,
      '',
    )
  ).scene
const map = await load('Collision')
map.add(await load('Roadside'))
const sim = createDrive(map)
Object.assign(sim.tune, assistedTune)
const { body, car, world, reset, step, velocity } = sim
const wheels = [0, 1, 2, 3]
const pos = () => body.translation()
const station = () => (8 * pos().x + 7 * pos().z) / Math.sqrt(113)
const along = () => (7 * pos().x - 8 * pos().z) / Math.sqrt(113)
const axis = -Math.atan2(7, 8)
function launch(s, d, y, yaw = axis) {
  reset({
    x: (8 * s + 7 * d) / Math.sqrt(113),
    y,
    z: (7 * s - 8 * d) / Math.sqrt(113),
    yaw,
  })
  run(0.8, '')
  assert.ok(wheels.every((i) => car.wheelIsInContact(i)))
}
function run(seconds, keys, check) {
  const held = new Set([...keys].map((c) => (c === ' ' ? 'Space' : 'Key' + c)))
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    step(held)
    assert.ok(Number.isFinite(velocity()) && pos().y > -5)
    check?.()
  }
}
function report(label) {
  console.log(
    label,
    's',
    station().toFixed(2),
    'd',
    along().toFixed(2),
    'height',
    pos().y.toFixed(2),
    'km/h',
    (velocity() * 3.6).toFixed(1),
  )
}
function contact() {
  assert.ok(wheels.every((i) => car.wheelIsInContact(i)))
}
assert.equal(world.colliders.len(), 29)
run(1, '')
contact()
assert.ok(Math.abs(velocity()) < 0.01)
const shifts = []
run(7.7, 'W', () => {
  contact()
  if (sim.gear > shifts.length + 1) shifts.push(velocity() * 3.6)
})
console.log('Upshifts km/h', shifts)
assert.equal(shifts.length, 2)
assert.ok(Math.abs(shifts[0] - 52) < 1 && Math.abs(shifts[1] - 99) < 1)
report('Outbound deck')
assert.ok(along() > 90 && velocity() > 28)
assert.ok(car.wheelEngineForce(0) === 0 && car.wheelEngineForce(1) === 0)
assert.ok(car.wheelEngineForce(2) > 0 && car.wheelEngineForce(3) > 0)
run(2, 'S', contact)
assert.ok(velocity() > 8 && velocity() < 16)
assert.ok(car.wheelBrake(0) > car.wheelBrake(2))
run(3, 'S', contact)
assert.ok(velocity() < -1)
report('Brake and reverse')
reset()
run(0.9, '')
assert.ok(Math.abs(along() + 30) < 0.04 && Math.abs(velocity()) < 0.01)
for (const turn of ['WA', 'WD']) {
  reset()
  run(0.9, '')
  run(2, 'W')
  run(0.25, turn)
  assert.ok(
    car.wheelSteering(0) > car.wheelSteering(1) &&
      car.wheelSteering(2) === 0 &&
      car.wheelSteering(3) === 0,
  )
  let touching = false
  run(3, turn, () => {
    assert.ok(station() > -4.6 && station() < 10.4)
    world.contactPairsWith(body.collider(0), (c) =>
      world.contactPair(body.collider(0), c, (m) => {
        for (let j = 0; j < m.numContacts(); j++)
          if (c.userData === 'Barrier_COL' && m.contactDist(j) < 0.001)
            touching = true
      }),
    )
  })
  assert.ok(touching)
  report(turn === 'WA' ? 'Left barrier' : 'Right barrier')
}
reset()
run(80 * dt, '')
run(3, 'W')
const initialSpeed = velocity()
const rotations = [...sim.rotation]
run(0.45, 'W ', () => {
  for (const i of [2, 3]) {
    assert.equal(sim.rotation[i], rotations[i])
    assert.equal(car.wheelEngineForce(i), 0)
    assert.ok(car.wheelBrake(i) > 0)
  }
  for (const i of [0, 1]) assert.equal(car.wheelBrake(i), 0)
})
assert.ok(
  velocity() < initialSpeed - 1 &&
    sim.rotation[0] < rotations[0] - 5 &&
    sim.slip[2] > 0.8,
)
run(0.2, 'W')
assert.ok(sim.rotation[2] < rotations[2] - 2 && car.wheelBrake(2) === 0)
report('Handbrake release')
reset()
run(80 * dt, '')
let yaw = 0
run(5, 'WA', () => {
  contact()
  assert.ok(sim.steer > 0)
  yaw += body.angvel().y * dt
})
console.log(
  'Slide yaw radians',
  yaw,
  'wheel rotations radians',
  ...sim.rotation,
)
assert.ok(yaw > 4 && sim.slip[2] > 0.9 && sim.slip[3] > 0.9)
assert.ok(Math.abs(sim.rotation[2]) > Math.abs(sim.rotation[0]) + 50)
run(1, '', () => {
  contact()
  assert.ok(sim.steer >= 0)
})
assert.equal(sim.steer, 0)
assert.ok(Math.abs(body.angvel().y) < 0.2 && sim.slip.every((x) => x === 0))
report('Lift recovery')
launch(50, -147, 2.2)
run(5.15, 'W', contact)
report('Under bypass')
assert.ok(along() > -100 && pos().y < 4)
launch(-45, 44, 3.2, axis - Math.PI / 2)
run(5.8, 'W', contact)
report('Under rail bridge')
assert.ok(station() > 20 && pos().y < 5)
launch(115, -106, 8.3, axis + Math.PI / 2)
run(7, 'W', contact)
report('Bypass deck')
assert.ok(station() < 33 && pos().y > 8)
launch(4.7, -67, 9.7)
run(9, 'W', contact)
report('Both rail deck joints')
assert.ok(along() > 85 && pos().y > 9)
launch(-165, -106, 7.5, axis + Math.PI / 2)
run(5.5, 'W', contact)
assert.ok(station() < -220)
report('A19 west exit')
launch(0.72, -36, 10.37, axis + Math.PI)
run(4.1, 'W', contact)
assert.ok(along() < -72)
report('Route 106 fork')
// The staggered bays share one raised crossing.
launch(-88, -162.4, 3.85, axis - Math.PI / 2)
run(4.4, 'W', contact)
report('Baltoji Voke crossing')
assert.ok(station() > -59)
launch(-283, -157.4, 4.1, axis + Math.PI / 2)
run(3.55, 'W', contact)
report('Roundabout entrance')
assert.ok(station() < -306)
// Traverse both checker bands and the junction under power.
launch(15, -161.6, 2.77, axis - Math.PI / 2)
run(5.2, 'W', contact)
report('Kirtimu table')
assert.ok(station() > 71)
for (const [s, d] of [
  [-63.7, 85],
  [61.5, 85],
]) {
  launch(s, d, 3.54, axis + Math.PI)
  run(4.3, 'W', contact)
  assert.ok(along() < 50)
  report('Divider approach')
}
function switchTest(angle, rate) {
  reset()
  run(0.8, '')
  run(7.7, 'W')
  sim.tune.slideLock = angle
  sim.tune.switchRate = rate
  run(0.19, 'A ', contact)
  const left = (sim.steer * 180) / Math.PI
  run(0.18, 'D ', contact)
  const right = (sim.steer * 180) / Math.PI
  console.log('Handbrake switch', angle, rate, left, right, velocity() * 3.6)
  assert.ok(velocity() > 22)
  return [left, right]
}
const [left, right] = switchTest(32, 320)
assert.ok(left > 20 && right < -20)
assert.equal(sim.tune.fade, 45)
// At 45% the normal angle can exceed a 10° slide floor. Isolate that floor with full taper.
sim.tune.fade = 100
const [limited] = switchTest(10, 320)
assert.ok(Math.abs(limited - 10) < 0.01)
sim.tune.fade = 45
const [, slow] = switchTest(32, 60)
assert.ok(slow > 0)
function slideTime(grip) {
  launch(4.7, -67, 9.7, axis + Math.PI / 2)
  sim.tune.sidewaysGrip = grip
  const speed = 14 / Math.sqrt(113)
  body.setLinvel({ x: 7 * speed, y: 0, z: -8 * speed }, true)
  const released = new Set()
  for (let frame = 1; frame <= 4 / dt; frame++) {
    step(released)
    contact()
    const { x, z } = body.linvel()
    if (Math.hypot(x, z) < 1) return frame * dt
  }
  assert.fail('Sideways launch did not settle within four seconds')
}
const baseline = slideTime(100)
assert.ok(baseline > 1.4 && baseline < 1.65)
assert.ok(slideTime(50) > baseline * 1.7)
assert.ok(slideTime(140) < baseline * 0.8)

Object.assign(sim.tune, defaultTune())
reset()
run(1, '')
const parked = pos()
run(5, '', contact)
assert.ok(Math.hypot(pos().x - parked.x, pos().z - parked.z) < 0.02)
assert.ok(
  Math.abs(sim.wheels.reduce((sum, w) => sum + w.load, 0) - 14764) < 200,
)
run(2, 'W', contact)
assert.ok(sim.rpm > 3500 && sim.rpm <= 7000)
assert.ok(sim.wheels[2].load > sim.wheels[0].load + 500)
run(0.5, '', contact)
assert.ok(sim.wheels.slice(2).every((w) => w.drive < 0))
run(0.4, 'S', contact)
assert.ok(sim.wheels[0].load > sim.wheels[2].load + 1000)
assert.ok(sim.wheels.some((w) => w.abs))
assert.ok(sim.wheels.every((w) => w.omega > 0 && w.ratio < 0))

reset()
run(1, '')
run(3, 'WS', contact)
assert.ok(Math.abs(velocity()) < 0.5)
assert.ok(sim.wheels.slice(2).every((w) => w.spinning && w.omega > 40))
assert.ok(sim.wheels.slice(0, 2).every((w) => w.omega < 2))
reset({ x: -14.26, y: 14, z: 27.38, yaw: axis })
run(0.3, 'W')
assert.ok(
  sim.wheels.every(
    (w) => !w.contact && w.load === 0 && w.fx === 0 && w.fy === 0,
  ),
)
assert.ok(sim.wheels[0].omega === 0 && sim.wheels[2].omega > 10)
reset()
assert.equal(sim.rpm, 900)
assert.ok(
  sim.wheels.every((w) => w.omega === 0 && w.ratio === 0 && !w.spinning),
)
console.log('Passed')

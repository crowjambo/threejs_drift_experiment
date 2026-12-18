import { assistedTune } from './assistedTune.mjs'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import { Mesh, BoxGeometry } from 'three'
import { createDrive, dt } from './src/drive.js'
import { defaultTune } from './src/tuning.js'

await R.init()
const road = new Mesh(new BoxGeometry(200, 1, 550))
road.name = 'Pave'
road.position.y = -0.5
const sim = createDrive(road)
function run(seconds, keys, check) {
  const held = new Set([...keys].map((k) => (k === ' ' ? 'Space' : 'Key' + k)))
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    sim.step(held)
    check?.()
  }
}
function start(settings = {}) {
  Object.assign(sim.tune, defaultTune(), settings)
  sim.reset({ x: 0, y: 0, z: 100, yaw: 0 })
  run(1, '')
}
for (const [turn, opposite, sign] of [
  ['A', 'D', 1],
  ['D', 'A', -1],
]) {
  start(assistedTune)
  run(3, 'W')
  assert.ok(sim.slideAngle < 1 && sim.gear === 2)
  run(1.5, 'W' + turn)
  assert.ok(sim.slideAngle > 10 && sim.slideAngle < 22)
  let spinning = 0
  run(4, 'W' + opposite, () => {
    assert.ok(sim.slideAngle > 12 && sim.slideAngle < 42)
    assert.ok(sim.velocity() > 9 && sim.body.angvel().y * sign > 0.3)
    assert.ok(sim.wheels.every((w) => w.contact))
    if (sim.wheels.slice(2).every((w) => w.ratio > 0.2)) spinning += dt
  })
  assert.ok(spinning > 3)
  run(1.5, '')
  assert.ok(sim.slideAngle < 2 && Math.abs(sim.body.angvel().y) < 0.1)
}
start({ abs: 0, brakeForce: 4000 })
run(3, 'W')
run(0.25, 'S')
assert.ok(sim.wheels.every((w) => w.locked && !w.abs && w.omega === 0))
start({ handTorque: 0 })
run(2, 'W')
run(0.3, 'W ')
assert.ok(sim.wheels[2].drive > 0 && !sim.wheels[2].locked)
start()
assert.equal(sim.tune.driftAngle, 0)
assert.equal(sim.tune.driftAssist, 0)
assert.equal(sim.tune.traction, 0)
run(1, 'W')
assert.ok(sim.wheels.slice(2).every((w) => w.spinning))
assert.equal(sim.tcCut, 0)
start({ driftAssist: 100 })
run(3, 'W')
run(1, 'WA')
run(0.6, 'WD', () => assert.equal(sim.tcCut, 0))
start({ ackermann: 0, fade: 0 })
run(0.4, 'A')
assert.equal(sim.wheels[0].steer, sim.wheels[1].steer)
start({ limiter: 60 })
run(7, 'W')
assert.ok(sim.velocity() * 3.6 > 57 && sim.velocity() * 3.6 <= 60)
start({ traction: 100, torque: 180 })
run(4, 'W')
const low = sim.velocity()
start({ traction: 100, torque: 400 })
run(4, 'W')
assert.ok(sim.velocity() > low + 2)
start({ traction: 100, finalDrive: 4 })
run(2.6, 'W')
assert.equal(sim.gear, 2)
start({ traction: 100, finalDrive: 2.5 })
run(2.6, 'W')
assert.equal(sim.gear, 1)
const height = sim.body.translation().y
Object.assign(sim.tune, { frontSpring: 40, rearSpring: 40 })
run(1, '')
assert.ok(sim.body.translation().y > height + 0.04)
start({ throttleRate: 1 })
run(0.4, 'W')
assert.ok(Math.abs(sim.throttle - 0.4) < 0.001)
start({ rearGrip: 60 })
run(2, 'W')
assert.ok(sim.velocity() < 8)
console.log('Power slides, recovery and live modifiers passed')
sim.world.free()

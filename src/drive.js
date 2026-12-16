import { defaultTune } from './tuning.js'
import R from '@dimforge/rapier3d-compat'
import { Vector3, Quaternion } from 'three'

export const dt = 1 / 120
export const ride = 0.52,
  radius = 0.32,
  mount = 0.024
const up = new Vector3(0, 1, 0)
const forward = new Vector3()
const q = new Quaternion()
const approach = (x, goal, step) =>
  x + Math.max(-step, Math.min(goal - x, step))
const spawn = { x: -14.26, y: 10.03, z: 27.38, yaw: -Math.atan2(7, 8) }

export function createDrive(map) {
  const tune = defaultTune()
  const rad = Math.PI / 180
  let steerLimit = 0,
    reversingTo = 0
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  world.timestep = dt
  const soft = new Set()
  const roads = new Set()
  map.updateMatrixWorld(true)
  map.traverse((o) => {
    if (!o.isMesh) return
    const p = o.geometry.attributes.position.clone().applyMatrix4(o.matrixWorld)
    const indices = Uint32Array.from(o.geometry.index.array)
    const desc = R.ColliderDesc.trimesh(
      p.array,
      indices,
      R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED,
    )
    const c = world.createCollider(desc.setFriction(0.53))
    c.userData = o.name
    if (/Earthworks|Grass|Sand|Rail.formation/i.test(o.name)) soft.add(c.handle)
    if (/Deck|Pave|Sand|Rail.formation|Earthworks|Grass/i.test(o.name))
      roads.add(c.handle)
  })
  for (const side of [-1, 1]) {
    world.createCollider(
      R.ColliderDesc.cuboid(1, 35, 286).setTranslation(side * 460, 0, 0),
    )
    world.createCollider(
      R.ColliderDesc.cuboid(461, 35, 1).setTranslation(0, 0, side * 285),
    )
  }
  world.step()
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setCanSleep(false)
      .setCcdEnabled(true)
      .setAngularDamping(0.18),
  )
  world.createCollider(
    R.ColliderDesc.roundCuboid(0.786, 0.24, 2.13, 0.09)
      .setTranslation(0, -0.047, 0.095)
      .setMass(1270)
      .setFriction(0.28),
    body,
  )
  world.createCollider(
    R.ColliderDesc.roundCuboid(0.62, 0.19, 1.05, 0.11)
      .setTranslation(0, 0.535, 0.24)
      .setMass(100),
    body,
  )
  // Put the drivetrain mass low, just aft of the front axle.
  world.createCollider(
    R.ColliderDesc.ball(0.17).setTranslation(0, -0.11, -1.23).setMass(135),
    body,
  )
  const car = world.createVehicleController(body)
  car.indexUpAxis = 1
  car.setIndexForwardAxis = 2
  for (let i = 0; i < 4; i++) {
    car.addWheel(
      { x: i % 2 ? 0.737 : -0.737, y: mount, z: i < 2 ? -1.3625 : 1.3625 },
      { x: 0, y: -1, z: 0 },
      { x: 1, y: 0, z: 0 },
      0.3,
      radius,
    )
    car.setWheelMaxSuspensionTravel(i, 0.14)
    car.setWheelSuspensionStiffness(i, 32)
    car.setWheelSuspensionCompression(i, 3.8)
    car.setWheelSuspensionRelaxation(i, 5.1)
    car.setWheelMaxSuspensionForce(i, 15700)
    // Rapier handles the suspension and longitudinal impulses. The tyre model
    // below owns lateral impulse so both forces share one grip budget.
    car.setWheelSideFrictionStiffness(i, 0)
    car.setWheelFrictionSlip(i, 2)
  }
  const slip = new Float32Array(4),
    loose = [false, false, false, false]
  const rotation = new Float64Array(4),
    extra = new Float32Array(4)
  const loads = new Float32Array(4)
  const right = new Vector3(),
    velocityLocal = new Vector3(),
    side = new Vector3()
  const lateral = new Vector3(),
    normal = new Vector3(),
    longitudinal = new Vector3()
  const surface = (c) => roads.has(c.handle)
  let wheelspin, steer, throttle, reverseDelay, gear, shift, braking
  const shifts = [0, 14.4, 27.5, 40, 52, 68]
  const pull = [0, 7920, 5280, 3350, 2410, 1840]
  const saturate = (x) => Math.max(0, Math.min(1, x))
  function reset(p = spawn) {
    body.setTranslation({ x: p.x, y: p.y + ride + 0.025, z: p.z }, true)
    body.setRotation(q.setFromAxisAngle(up, p.yaw), true)
    body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    wheelspin = steer = throttle = reverseDelay = shift = 0
    reversingTo = 0
    gear = 1
    braking = false
    rotation.fill(0)
    extra.fill(0)
    slip.fill(0)
    loose.fill(false)
    loads.fill(3690)
    for (let i = 0; i < 4; i++) {
      car.setWheelSteering(i, 0)
      car.setWheelEngineForce(i, 0)
      car.setWheelBrake(i, 0)
    }
  }
  function velocity() {
    forward.set(0, 0, -1).applyQuaternion(q.copy(body.rotation()))
    return forward.dot(body.linvel())
  }
  const grip = (i) =>
    ((loose[i] ? 0.51 : 1.04) * (i < 2 ? tune.frontGrip : tune.rearGrip)) / 100
  function step(keys) {
    const v = velocity(),
      speed = Math.abs(v)
    right.set(1, 0, 0).applyQuaternion(q)
    const slide = right.dot(body.linvel())
    const turn = Number(keys.has('KeyA')) - Number(keys.has('KeyD'))
    const gas = keys.has('KeyW'),
      back = keys.has('KeyS')
    const handbrake = keys.has('Space')
    reverseDelay =
      !handbrake && back && !gas && v < 0.35 ? reverseDelay + dt : 0
    braking =
      (back && (gas || reverseDelay < 0.32)) ||
      (gas && v < -0.3 && throttle <= 0)
    const demand = braking ? 0 : gas ? 1 : back ? -1 : 0
    throttle = braking ? 0 : approach(throttle, demand, dt * (demand ? 4 : 6))
    shift = Math.max(0, shift - dt)
    if (shift === 0) {
      if (speed > shifts[gear] && gear < 5) {
        gear++
        shift = 0.22
      } else if (gear > 1 && speed < shifts[gear - 1] * 0.77) {
        gear--
        shift = 0.12
      }
    }
    const groundSpeed = Math.hypot(v, slide)
    // Speed taper applies to normal driving. Space or lateral slip opens
    // extra steering travel without ever choosing a direction for the driver.
    const taper = 1 / (1 + (Math.max(0, groundSpeed - 4) / 5.5) ** 2)
    const normalLock = tune.lock * rad
    const roadLimit =
      normalLock - ((normalLock - 0.014) * (1 - taper) * tune.fade) / 100
    const slipAngle = Math.atan2(Math.abs(slide), Math.max(speed, 3))
    const slidingAmount = handbrake ? 1 : saturate((slipAngle / rad - 5) / 12)
    steerLimit =
      roadLimit + Math.max(0, tune.slideLock * rad - roadLimit) * slidingAmount
    // Carry a direction change through centre, even before the chassis rotates.
    if (turn !== reversingTo) reversingTo = turn * steer < 0 ? turn : 0
    const countering =
      reversingTo !== 0 || (turn * slide < 0 && slipAngle > 5 * rad)
    const rate = !turn
      ? tune.returnRate
      : countering
        ? tune.switchRate
        : tune.rate
    steer = approach(steer, turn * steerLimit, dt * rate * rad)
    if (Math.abs(steer - turn * steerLimit) < 1e-6) reversingTo = 0
    // A tight first-gear launch sustains wheelspin until the driver lifts or unwinds.
    const burnout =
      gas &&
      !handbrake &&
      !back &&
      gear === 1 &&
      turn !== 0 &&
      ((Math.abs(steer) > 0.46 && groundSpeed < 6) ||
        (wheelspin > 0.5 && groundSpeed < 11))
    wheelspin = approach(wheelspin, burnout ? 1 : 0, dt * (burnout ? 4 : 3))
    const force =
      throttle *
      (throttle < 0
        ? Math.max(0, 4050 * (1 - speed / 12))
        : (tune.power / 100) * pull[gear] * (shift > 0 ? 0.14 : 1))
    const diff = loads[2] + loads[3]
    const hold = !demand && speed < 0.4
    for (let i = 0; i < 4; i++) {
      const front = i < 2
      loose[i] = soft.has(car.wheelGroundObject(i)?.handle)
      const ratio = ((i === 0 ? 1 : -1) * 0.737) / 2.725
      car.setWheelSteering(
        i,
        front ? Math.atan(Math.tan(steer) / (1 - ratio * Math.tan(steer))) : 0,
      )
      const capacity = loads[i] * grip(i)
      const locked = !front && handbrake
      const drive =
        front || locked
          ? 0
          : force *
            (0.225 + (0.55 * loads[i]) / Math.max(1, diff)) *
            (1 + 0.6 * wheelspin)
      const thrust =
        Math.sign(drive) *
        Math.min(capacity * (0.975 - 0.535 * wheelspin), Math.abs(drive))
      car.setWheelEngineForce(i, thrust)
      car.setWheelBrake(
        i,
        locked
          ? capacity * dt
          : braking
            ? Math.min(front ? 4300 : 2550, capacity * 0.94) * dt
            : hold
              ? 28
              : 0,
      )
    }
    car.updateVehicle(dt, R.QueryFilterFlags.ONLY_FIXED, undefined, surface)
    for (let i = 0; i < 4; i++) {
      const front = i < 2
      const locked = !front && handbrake
      if (locked) extra[i] = 0
      if (!car.wheelIsInContact(i)) {
        slip[i] = 0
        loads[i] = 0
        if (!locked) rotation[i] -= (dt * (v + extra[i])) / radius
        continue
      }
      const p = car.wheelContactPoint(i)
      normal.copy(car.wheelContactNormal(i))
      const a = car.wheelSteering(i)
      side
        .copy(right)
        .multiplyScalar(Math.cos(a))
        .addScaledVector(forward, Math.sin(a))
        .projectOnPlane(normal)
        .normalize()
      longitudinal.crossVectors(normal, side)
      velocityLocal.copy(body.velocityAtPoint(p))
      const cross = velocityLocal.dot(side),
        rolling = velocityLocal.dot(longitudinal)
      const load = Math.max(0, car.wheelSuspensionForce(i))
      loads[i] += (load - loads[i]) * 0.27
      const capacity = Math.max(1, load * grip(i))
      const fraction = Math.min(
        0.99,
        Math.abs(car.wheelForwardImpulse(i)) / (dt * capacity),
      )
      const angle = Math.atan2(cross, Math.max(3, Math.abs(rolling)))
      const tireGrip =
        Math.sqrt(1 - fraction * fraction) *
        (front
          ? 1
          : 1 - (0.28 + 0.27 * saturate(1 - Math.abs(slide) / 2)) * wheelspin)
      const saturation = Math.tanh(angle * (front ? 10 : 11.5))
      const sliding = saturate((Math.abs(angle) - 0.11) / 0.34)
      const slideGrip = 1 + (tune.sidewaysGrip / 100 - 1) * sliding
      const forceY =
        -capacity * tireGrip * saturation * (1 - 0.18 * sliding) * slideGrip
      body.applyImpulseAtPoint(
        lateral.copy(side).multiplyScalar(forceY * dt),
        p,
        true,
      )
      if (locked) {
        // The entire contact speed becomes scrub when the wheel stops turning.
        slip[i] = saturate((Math.hypot(rolling, cross) - 2.7) / 6.7)
        continue
      }
      const spinning = front
        ? 0
        : saturate(
            ((Math.abs(force) * (1 + wheelspin * 0.6)) /
              Math.max(1, diff * grip(i)) -
              0.97 +
              sliding * 0.7) *
              2.5,
          ) * Math.abs(throttle)
      extra[i] = approach(
        extra[i],
        Math.sign(throttle) * spinning * 13,
        dt * 42,
      )
      rotation[i] -= ((rolling + extra[i]) * dt) / radius
      const scrub = Math.hypot(extra[i], cross)
      slip[i] = saturate((scrub - 2.7) / 6.7)
    }
    const drag = 180 + 0.404 * speed * speed + (demand ? 0 : 310)
    if (speed > 0.12)
      body.applyImpulse(forward.multiplyScalar(-Math.sign(v) * drag * dt), true)
    world.step()
    if (body.translation().y < -20) reset()
  }
  reset()
  return {
    tune,
    get steerLimit() {
      return steerLimit
    },
    body,
    car,
    world,
    reset,
    step,
    velocity,
    rotation,
    slip,
    loose,
    get gear() {
      return gear
    },
    get braking() {
      return braking
    },
    get spin() {
      return rotation[2]
    },
    get steer() {
      return steer
    },
  }
}

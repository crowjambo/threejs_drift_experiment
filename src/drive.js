import { createPowertrain } from './powertrain.js'
import { radius, solveTire } from './contactPatch.js'
import { defaultTune } from './tuning.js'
import R from '@dimforge/rapier3d-compat'
import { Vector3, Quaternion } from 'three'

export const dt = 1 / 120
export const ride = 0.52,
  mount = 0.024
export { radius }
const clamp = (x) => Math.max(0, Math.min(1, x))
const travel = 0.37
const halfTrack = 0.737
const wheelbase = 2.725

function wheel(i) {
  const front = i < 2
  return {
    front,
    mount: new Vector3(
      i % 2 ? halfTrack : -halfTrack,
      mount,
      ((front ? -1 : 1) * wheelbase) / 2,
    ),
    point: new Vector3(),
    normal: new Vector3(),
    across: new Vector3(),
    along: new Vector3(),
    length: travel,
    contact: false,
    load: 0,
    steer: 0,
    omega: 0,
    rolling: 0,
    cross: 0,
    drive: 0,
    brake: 0,
    ratio: 0,
    angle: 0,
    spinning: false,
    overload: 0,
    sideGrip: 0,
  }
}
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
  const slip = new Float32Array(4),
    rotation = new Float64Array(4),
    loose = Array(4).fill(false)
  const right = new Vector3(),
    localUp = new Vector3(),
    speedAt = new Vector3()
  const ray = new R.Ray(new Vector3(), new Vector3())
  const surface = (c) => roads.has(c.handle)
  const impulse = new Vector3()
  let tcCut, closing, handTime, pullSpeed, slideRate
  let wheels, engine, steer, throttle, brake, reverseDelay, braking, reverse
  let intent, control, previousSlide, traction, reach, counter
  const car = {
    wheelIsInContact: (i) => wheels[i].contact,
    wheelSuspensionLength: (i) => wheels[i].length,
    wheelSteering: (i) => wheels[i].steer,
    wheelEngineForce: (i) => wheels[i].drive / radius,
    wheelBrake: (i) => (wheels[i].brake * dt) / radius,
    wheelContactPoint: (i, out) => out.copy(wheels[i].point),
    wheelContactNormal: (i, out) => out.copy(wheels[i].normal),
  }
  function reset(p = spawn) {
    body.setTranslation({ x: p.x, y: p.y + ride + 0.025, z: p.z }, true)
    body.setRotation(q.setFromAxisAngle(up, p.yaw), true)
    body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    wheels = [0, 1, 2, 3].map(wheel)
    engine = createPowertrain(tune)
    steerLimit = steer = throttle = brake = reverseDelay = reversingTo = 0
    intent = control = previousSlide = counter = 0
    tcCut = closing = handTime = pullSpeed = slideRate = 0
    traction = 1
    reach = 0.7
    reverse = braking = false
    rotation.fill(0)
    slip.fill(0)
    loose.fill(false)
  }

  function velocity() {
    forward.set(0, 0, -1).applyQuaternion(q.copy(body.rotation()))
    return forward.dot(body.linvel())
  }

  function contacts(position) {
    localUp.copy(up).applyQuaternion(q)
    ray.dir.copy(localUp).negate()
    const tangent = Math.tan(steer)
    for (const [i, w] of wheels.entries()) {
      w.steer = w.front
        ? Math.atan(
            tangent /
              (1 + ((tune.ackermann / 100) * w.mount.x * tangent) / wheelbase),
          )
        : 0
      ray.origin.copy(w.mount).applyQuaternion(q).add(position)
      if (w.steer) {
        speedAt.copy(body.velocityAtPoint(ray.origin))
        const fwd = speedAt.dot(forward),
          side = speedAt.dot(right)
        const travelAngle = Math.atan2(-side * Math.sign(fwd), Math.abs(fwd))
        const strength =
          (tune.fade / 100) *
          Math.max(1 - intent, counter) *
          clamp((Math.hypot(fwd, side) - 1) / 2) *
          clamp((90 - Math.abs(travelAngle) / rad) / 15)
        const allowed = Math.max(
          0,
          Math.sign(w.steer) * travelAngle + (tune.peakAngle - closing) * rad,
        )
        w.steer +=
          strength *
          (Math.sign(w.steer) * Math.min(allowed, Math.abs(w.steer)) - w.steer)
        // Countersteer follows the front contact's direction while leaving slip for cornering.
        const catchStrength =
          counter *
          (tune.driftAssist / 100) *
          clamp(throttle * 2) *
          clamp((previousSlide - 5) / 8) *
          clamp((fwd - 3) / 3) *
          intent
        if (tune.driftAngle > 0 && catchStrength && travelAngle * w.steer > 0) {
          const correction =
            (previousSlide - tune.driftAngle) * 0.4 + slideRate * 0.22
          const target = Math.max(
            0,
            Math.abs(travelAngle) + (correction - 4) * rad,
          )
          w.steer +=
            catchStrength *
            (Math.sign(w.steer) * Math.min(target, Math.abs(w.steer)) - w.steer)
        }
      }
      const hit = world.castRayAndGetNormal(
        ray,
        travel + radius,
        false,
        R.QueryFilterFlags.ONLY_FIXED,
        undefined,
        undefined,
        body,
        surface,
      )
      w.contact = !!hit && localUp.dot(hit.normal) > 0.25
      loose[i] = w.loose = w.contact && soft.has(hit.collider.handle)
      w.mu =
        ((w.loose ? 0.51 : 1.04) * (w.front ? tune.frontGrip : tune.rearGrip)) /
        100
      if (!w.contact) {
        w.length = travel
        w.load = w.rolling = w.cross = 0
        continue
      }
      w.length = hit.timeOfImpact - radius
      w.point.copy(ray.origin).addScaledVector(ray.dir, hit.timeOfImpact)
      w.normal.copy(hit.normal)
      speedAt.copy(body.velocityAtPoint(w.point))
      w.along
        .copy(forward)
        .multiplyScalar(Math.cos(w.steer))
        .addScaledVector(right, -Math.sin(w.steer))
        .projectOnPlane(w.normal)
        .normalize()
      w.across.crossVectors(w.along, w.normal)
      w.rolling = speedAt.dot(w.along)
      w.cross = speedAt.dot(w.across)
      const alignment = localUp.dot(w.normal)
      const compressionSpeed = -speedAt.dot(w.normal) / alignment
      const damping = compressionSpeed > 0 ? tune.bump : tune.rebound
      w.load = Math.max(
        0,
        (travel - w.length) *
          (w.front ? tune.frontSpring : tune.rearSpring) *
          1000 +
          compressionSpeed * damping,
      )
    }
    for (const i of [0, 2]) {
      const left = wheels[i],
        rightWheel = wheels[i + 1]
      const bar =
        (rightWheel.length - left.length) *
        (i === 0 ? tune.frontBar : tune.rearBar) *
        1000
      if (left.contact)
        left.load = Math.min(15700, Math.max(0, left.load + bar))
      if (rightWheel.contact)
        rightWheel.load = Math.min(15700, Math.max(0, rightWheel.load - bar))
    }
  }

  function steering(turn, speed, v, slide, yaw, handbrake, burnout) {
    const assist = tune.driftAssist / 100
    const rear = slide + (yaw * wheelbase) / 2
    const rearAngle = Math.atan2(Math.abs(rear), Math.max(1, Math.abs(v))) / rad
    const angle = Math.atan2(Math.abs(slide), Math.max(1, Math.abs(v))) / rad
    const rate = (angle - previousSlide) / dt
    previousSlide = angle
    slideRate = rate
    const correcting = turn * rear * Math.sign(v) < 0
    const powerSlide =
      turn &&
      !correcting &&
      v > 9 &&
      throttle > 0.9 &&
      Math.abs(steer) > 0.21 &&
      rearAngle > 4
    if (handbrake || burnout || powerSlide)
      intent = approach(intent, 1, 3.3 * dt)
    else if (speed < 1 || rearAngle < 8) intent = approach(intent, 0, dt)
    counter = approach(counter, correcting ? 1 : 0, dt * 8)
    if (braking || throttle < 0.15 || (!correcting && turn && rate > 0))
      control = approach(control, 0, 4 * dt)
    else if (speed > 1 && rearAngle > 20 - 12 * intent * assist)
      control = approach(control, 1, dt * (intent > 0.5 ? 3.3 : 1))

    const lock = tune.lock * rad
    const minRadius = wheelbase / Math.tan(lock)
    const grip = (1.04 * 9.81 * minRadius) / Math.max(1, speed * speed)
    const room = 1.2 - 0.5 * clamp((rearAngle - 4) / 4.8)
    reach = approach(
      reach,
      turn && reach * grip < 1 ? room : 0.7,
      dt * (turn ? 1.5 : 0.5),
    )
    const limit = reach * grip
    const lead = v > 3 ? 1.2 * (limit - (turn * yaw * minRadius) / v) : 0
    const assisted = clamp(limit + Math.max(0, lead) * (1 - intent))
    const road = lock * (1 - (tune.fade / 100) * (1 - assisted))
    const open = handbrake ? 1 : Math.max(intent, clamp((angle - 5) / 12))
    steerLimit = road + Math.max(0, tune.slideLock * rad - road) * open
    if (turn !== reversingTo) reversingTo = turn * steer < 0 ? turn : 0
    const fast = reversingTo || (correcting && rearAngle > 5)
    const speedDeg = !turn
      ? tune.returnRate
      : fast
        ? tune.switchRate
        : tune.rate
    steer = approach(steer, turn * steerLimit, dt * speedDeg * rad)
    if (Math.abs(steer - turn * steerLimit) < 1e-6) reversingTo = 0
    closing = counter * 0.1 * Math.max(0, -rate)
    if (!tune.driftAngle || !assist) return 1
    closing +=
      counter *
      control *
      assist *
      clamp((throttle - 0.15) / 0.15) *
      clamp(rearAngle / tune.peakAngle) *
      1.5 *
      Math.max(0, tune.driftAngle - angle - 0.1 * Math.max(0, rate))
    const ahead = angle + 0.15 * Math.max(0, rate)
    return (
      1 -
      counter *
        assist *
        (0.8 - 0.15 * control) *
        clamp((ahead - tune.driftAngle - 5 - 5 * control) / (15 + 5 * control))
    )
  }

  function step(keys) {
    const v = velocity()
    right.set(1, 0, 0).applyQuaternion(q)
    const slide = right.dot(body.linvel()),
      speed = Math.hypot(v, slide)
    const turn = Number(keys.has('KeyA')) - Number(keys.has('KeyD'))
    const gas = keys.has('KeyW'),
      back = keys.has('KeyS'),
      handbrake = keys.has('Space') && tune.handTorque > 0
    const burnout =
      gas &&
      !handbrake &&
      !reverse &&
      ((back && speed < 4) ||
        (turn &&
          (speed < 6 || (intent > 0.5 && speed < 11)) &&
          Math.abs(steer) > 0.43))
    reverseDelay =
      back && !gas && !handbrake && v < 0.35 ? reverseDelay + dt : 0
    if (reverseDelay >= 0.32) reverse = true
    if (gas && v >= -0.3) reverse = false
    braking = (back && (!reverse || gas)) || (gas && reverse)
    const accelerating = burnout || (!braking && (gas || back))
    throttle = approach(
      throttle,
      accelerating ? 1 : 0,
      dt * (braking ? 15 : accelerating ? tune.throttleRate : tune.liftRate),
    )
    brake = approach(brake, braking ? 1 : 0, dt * tune.brakeRate)
    const driftDrive = steering(
      turn,
      speed,
      v,
      slide,
      body.angvel().y,
      handbrake,
      burnout,
    )
    contacts(body.translation())
    if (!handTime) pullSpeed = speed
    handTime = handbrake ? handTime + dt : 0
    const release =
      (tune.handAssist / 100) *
      clamp((pullSpeed * 3.6 - 50) / 30) *
      clamp((1.5 - handTime) / 0.7) *
      clamp((previousSlide + 0.2 * Math.max(0, slideRate) - 20) / 10)
    const hand = handbrake ? 1 - release : 0
    engine.step(dt, throttle, reverse, hand > 0, v, wheels)
    const hold = !gas && !back && speed < 0.4
    distributeTorque(v, driftDrive, hand, burnout, hold)
    applyForces(hold)
    world.step()
    if (body.translation().y < -20) reset()
  }

  function distributeTorque(v, driftDrive, hand, burnout, hold) {
    const left = wheels[2],
      rearRight = wheels[3]
    const direction = Math.sign(left.drive + rearRight.drive)
    const spin = Math.max(left.ratio * direction, rearRight.ratio * direction)
    const overload = Math.max(left.overload, rearRight.overload)
    const tc = (tune.traction / 100) * (1 - intent)
    const cut = Math.max(
      clamp((spin - tune.peakSlip * 0.008) / (tune.peakSlip * 0.024)),
      clamp((overload - 1.1) / 0.5),
    )
    const target = 1 - cut * tc - (1 - driftDrive) * intent
    traction = approach(traction, target, dt * (target < traction ? 8 : 3))
    const drivePeak =
      2 * radius * Math.max(left.load * left.mu, rearRight.load * rearRight.mu)
    const peakScale = Math.min(
      1,
      drivePeak / Math.max(1, Math.abs(left.drive + rearRight.drive)),
    )
    const driving = direction * v >= 0 && throttle > 0
    const scale = traction * (1 - tc * (1 - peakScale))
    tcCut = driving && drivePeak > 0 ? 1 - scale : 0
    const frontBrake = (tune.brakeForce * tune.bias) / 100
    for (const w of wheels) {
      w.locked = !w.front && hand * tune.handTorque > radius * w.mu * w.load
      w.driftIntent = intent
      w.driftGrip = w.front ? 0 : (control * tune.driftAssist) / 100
      w.brake = Math.max(
        w.front ? 0 : hand * tune.handTorque,
        hold
          ? 1100
          : brake *
              (w.front
                ? frontBrake
                : burnout
                  ? 0
                  : tune.brakeForce - frontBrake),
      )
      if (!w.front && driving && drivePeak > 0) {
        w.drive *= scale
        const other = w === left ? rearRight : left
        const excess = direction * (w.omega - other.omega)
        w.brake += tc * clamp((excess - 6) / 20) * tune.tractionBrake
      }
    }
  }

  function applyForces(hold) {
    for (const [i, w] of wheels.entries()) {
      solveTire(w, dt, tune)
      if (hold && w.load > 0) {
        const staticX = w.load * (w.along.y - (0.5 * w.rolling) / (9.81 * dt))
        const staticY = w.load * (w.across.y - (0.5 * w.cross) / (9.81 * dt))
        const scale = Math.min(
          1,
          (w.load * w.mu) / Math.max(1, Math.hypot(staticX, staticY)),
        )
        w.fx = staticX * scale
        w.fy = staticY * scale
        w.omega = 0
        w.spinning = false
      }
      rotation[i] -= w.omega * dt
      slip[i] = w.load
        ? clamp(
            (Math.hypot(
              w.spinning || w.locked ? w.omega * radius - w.rolling : 0,
              w.cross,
            ) -
              2.7) /
              5.8,
          )
        : 0
      if (!w.contact) continue
      impulse
        .copy(w.normal)
        .multiplyScalar(w.load)
        .addScaledVector(w.along, w.fx)
        .addScaledVector(w.across, w.fy)
      // Effective roll centre above the road for the E46 suspension.
      const forcePoint = speedAt
        .copy(w.point)
        .addScaledVector(localUp, tune.rollCenter / 100)
      body.applyImpulseAtPoint(impulse.multiplyScalar(dt), forcePoint, true)
    }
    impulse.copy(body.linvel())
    body.applyImpulse(
      impulse.multiplyScalar(-0.6125 * tune.dragArea * impulse.length() * dt),
      true,
    )
  }
  reset()
  return {
    tune,
    get slideAngle() {
      return previousSlide
    },
    get tcCut() {
      return tcCut
    },
    get throttle() {
      return throttle
    },
    get brake() {
      return brake
    },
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
    get wheels() {
      return wheels
    },
    get rpm() {
      return engine.rpm
    },
    get gear() {
      return engine.gear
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

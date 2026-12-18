import { radius } from './contactPatch.js'

const rpmPerRad = 30 / Math.PI
const idle = 900
const clamp01 = (x) => Math.min(1, Math.max(0, x))
const approach = (x, target, step) =>
  x + Math.max(-step, Math.min(step, target - x))

function torqueAt(rpm, { torque, peakRpm: peak, redline }) {
  if (rpm < peak)
    return torque * (1 - 0.39 * ((peak - rpm) / (peak - idle)) ** 2)
  return torque * (1 - 0.163 * ((rpm - peak) / (redline - peak)) ** 2)
}

const turningSpeed = (wheel) =>
  wheel.spinning ? wheel.omega : wheel.rolling / radius

export function createPowertrain(tune) {
  let gear = 1
  let rpm = idle
  let shiftDelay = 0

  function step(dt, throttle, reverse, disconnected, speed, wheels) {
    const { finalDrive, redline, power, shiftRpm } = tune
    const left = wheels[2]
    const right = wheels[3]
    if (reverse !== gear < 0) {
      gear = reverse ? -1 : 1
      shiftDelay = 0
    }

    // Shift by road speed so spinning the wheels cannot trigger an upshift.
    shiftDelay = Math.max(0, shiftDelay - dt)
    if (gear > 0 && !shiftDelay && !disconnected && (left.load || right.load)) {
      const roadRpm =
        (Math.abs(speed) / radius) *
        tune['gear' + gear] *
        finalDrive *
        rpmPerRad
      const previous = gear
      if (roadRpm > shiftRpm && gear < 5) gear++
      else if (
        gear > 1 &&
        roadRpm < tune.downshift &&
        (roadRpm * tune['gear' + (gear - 1)]) / tune['gear' + gear] <
          shiftRpm * 0.9
      )
        gear--
      if (gear !== previous) shiftDelay = tune.shiftTime / 1000
    }

    const ratio = (gear < 0 ? -3.8 : tune['gear' + gear]) * finalDrive
    const shaft = (left.omega + right.omega) * 0.5 * ratio * rpmPerRad
    const shaftSpeed = Math.abs(shaft)
    const leftSpeed = turningSpeed(left)
    const rightSpeed = turningSpeed(right)
    const release = idle * 1.25
    const clutch = clamp01(throttle / (tune.clutch / 100))
    const torque = (torqueAt(rpm, tune) * throttle * power) / 100
    if (disconnected) {
      rpm = approach(
        rpm,
        throttle ? redline : idle,
        (throttle ? torque * 11 : 1800) * dt,
      )
    } else if (clutch === 1) {
      rpm = Math.max(
        tune.launch,
        Math.abs((leftSpeed + rightSpeed) * 0.5 * ratio * rpmPerRad),
      )
    } else if (throttle > 0) {
      rpm = approach(
        rpm + torque * 11 * dt,
        Math.max(idle, shaftSpeed),
        clutch * 900 * dt,
      )
    } else if (shaftSpeed > release) {
      rpm = approach(rpm, shaftSpeed, 2600 * dt)
    } else {
      rpm = approach(rpm, idle, 1800 * dt)
    }
    rpm = Math.max(idle, Math.min(redline, rpm))

    const engineBrake =
      tune.engineBrake *
      Math.sign(shaft) *
      clamp01((shaftSpeed - release) / (0.9 * redline - release))
    const limiter = clamp01((redline - rpm) / 240)
    const engagement = disconnected ? 0 : clamp01(1 - shiftDelay / 0.18)
    let drive = (torque * clutch * limiter - engineBrake) * ratio * engagement
    if (drive * speed > 0) {
      const limit = gear < 0 ? 44 : tune.limiter
      drive *= clamp01((limit - Math.abs(speed) * 3.6) / 2)
    }

    const spinning = left.spinning || right.spinning
    const transfer = spinning
      ? (tune.diffLock / 200) *
        Math.abs(drive) *
        Math.max(-1, Math.min(1, (leftSpeed - rightSpeed) / 6))
      : 0
    left.drive = drive / 2 - transfer
    right.drive = drive / 2 + transfer
    const share = left.spinning && right.spinning ? 0.5 : 0.25
    left.inertiaExtra = right.inertiaExtra =
      tune.engineInertia * ratio ** 2 * share * engagement
  }

  return {
    step,
    get gear() {
      return gear
    },
    get rpm() {
      return rpm
    },
  }
}

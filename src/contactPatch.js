export const radius = 0.32
const clamp = (x, limit = 1) => Math.max(-limit, Math.min(limit, x))
const smooth = (t) => t * t * (3 - 2 * t)
const rise = (t) => t * (1 + t * (1 - t))
const slow = (omega, delta) => omega - clamp(omega, delta)

function longitudinal(ratio, peakRatio, slideFriction) {
  if (ratio < peakRatio) return rise(ratio / peakRatio)
  return (
    1 -
    (1 - slideFriction / 100) *
      smooth(Math.min(1, (ratio - peakRatio) / (1 - peakRatio)))
  )
}

function lateral(angle, peakAngle) {
  const t = angle / peakAngle
  if (t < 1) return 1.05 * rise(t)
  if (t < 3) return 1.05 - 0.05 * smooth((t - 1) / 2)
  return 1 - 0.12 * smooth((t - 3) / 12)
}

// Invert the rising branch after the friction circle limits a rolling tire.
function rollingSlip(grip, peakRatio) {
  if (!grip) return 0
  let low = 0,
    high = 1
  for (let i = 0; i < 12; i++) {
    const mid = (low + high) / 2
    if (rise(mid) < Math.abs(grip)) low = mid
    else high = mid
  }
  return Math.sign(grip) * high * peakRatio
}

export function solveTire(w, dt, tune) {
  const peakRatio = tune.peakSlip / 100
  const peakAngle = (tune.peakAngle * Math.PI) / 180
  const peakTangent = Math.tan(peakAngle)
  const inertia = 0.5 * tune.wheelMass * radius ** 2
  const locked =
    w.locked || (!tune.abs && w.load > 0 && w.brake > w.mu * w.load * radius)
  w.locked = locked
  const { load, rolling, cross } = w
  const spinInertia = inertia + (w.inertiaExtra ?? 0)
  w.abs = false
  w.overload = 0
  if (load <= 0) {
    w.fx = w.fy = w.ratio = w.angle = w.sideGrip = w.longGrip = 0
    w.spinning = true
    w.omega = locked
      ? 0
      : slow(
          w.omega + (w.drive * dt) / spinInertia,
          ((w.brake + 5) * dt) / spinInertia,
        )
    return
  }

  const speed = Math.abs(rolling)
  const capacity = load * w.mu
  const peakTorque = capacity * radius
  const sideShare = clamp(w.sideGrip ?? 0, 1.05) / 1.05
  const brakeLimit =
    peakTorque * (w.front ? 1 : Math.max(0.2, Math.sqrt(1 - sideShare ** 2)))
  const brake = tune.abs ? Math.min(w.brake, brakeLimit) : w.brake
  w.abs = !locked && speed >= 0.4 && brake < w.brake
  const drive = w.abs && w.drive * rolling < 0 ? 0 : w.drive
  if (locked) w.omega = 0
  const slip = w.omega * radius - rolling
  const torque = Math.abs(drive)
  w.spinning =
    !locked &&
    !w.front &&
    !w.abs &&
    (torque > (1.25 - 0.7 * w.driftIntent * sideShare ** 2) * peakTorque ||
      (Boolean(w.spinning) &&
        (torque > peakTorque ||
          Math.abs(slip) > Math.max(1, speed * peakRatio))))

  w.angle = Math.atan2(Math.abs(cross), speed)
  const slide = clamp(Math.max(0, (w.angle - peakAngle) / 0.34))
  const sideScale = 1 + slide * (tune.sidewaysGrip / 100 - 1)
  let y = lateral(w.angle, peakAngle)
  let x
  const holding = speed < 0.4 && (locked || brake > 0)
  if (holding) {
    x = clamp(
      (-rolling * 180) / (dt * capacity),
      locked ? 1 : brake / peakTorque,
    )
  } else if (locked || w.spinning) {
    const k = speed ? slip / speed : Math.sign(slip)
    const tangent = Math.tan(Math.min(w.angle, 1.5))
    const combined = Math.hypot(k / peakRatio, tangent / peakTangent)
    const magnitude = Math.hypot(k, tangent) || 1
    x =
      (longitudinal(combined * peakRatio, peakRatio, tune.slideFriction) * k) /
      magnitude
    const sliding =
      (lateral(Math.atan(combined * peakTangent), peakAngle) * tangent) /
      magnitude
    y = sliding + (y - sliding) * (locked ? 0 : (w.driftGrip ?? 0))
    const available = Math.max(
      brake,
      (Math.abs(slip) * spinInertia) / (radius * dt),
    )
    const old = w.longGrip ?? 0
    const relaxation = Math.min(
      1,
      (Math.abs(slip) * dt) / (tune.longRelax / 1000),
    )
    x = clamp(old + (x - old) * relaxation, available / peakTorque)
  } else {
    x = clamp((drive - Math.sign(rolling) * brake) / peakTorque)
  }

  const target = -Math.sign(cross) * y
  const previous = w.sideGrip * target > 0 ? w.sideGrip : 0
  w.sideGrip =
    previous +
    (target - previous) *
      Math.min(1, (Math.abs(cross) * dt) / (tune.sideRelax / 1000))
  y = clamp(w.sideGrip, (Math.abs(cross) * 180) / (dt * capacity))
  const circle = Math.hypot(x, y / 1.05)
  if (!locked && !w.spinning) w.overload = circle
  if (circle > 1) {
    x /= circle
    y /= circle
  }
  w.longGrip = x
  const resistance = tune.resistance / 100 + (w.loose ? 0.015 : 0)
  w.fx = capacity * x - resistance * load * clamp(rolling / 0.1)
  w.fy = capacity * y * sideScale

  if (locked || w.spinning) {
    w.ratio = speed ? clamp(slip / speed) : Math.sign(slip)
    const delta = ((drive - x * peakTorque) * dt) / spinInertia
    w.omega = locked ? 0 : slow(w.omega + delta, (brake * dt) / spinInertia)
  } else {
    w.ratio = rollingSlip(x, peakRatio)
    w.omega = (rolling + speed * w.ratio) / radius
  }
}

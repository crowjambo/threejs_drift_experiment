const groups = {
  Drift: [
    ['slideLock', 'Slide steering angle', 0, 45, 1, 45, '°'],
    ['sidewaysGrip', 'Sideways grip', 50, 140, 5, 100, '%'],
    ['switchRate', 'Countersteer speed', 60, 600, 10, 320, '°/s'],
    ['diffLock', 'Differential lock', 0, 100, 1, 100, '%'],
    ['traction', 'Traction control', 0, 100, 5, 0, '%'],
    ['tractionBrake', 'Traction brake', 0, 800, 10, 400, ' Nm'],
    ['driftAssist', 'Drift assist', 0, 100, 5, 0, '%'],
    ['driftAngle', 'Target drift angle', 0, 55, 1, 0, '°'],
    ['handAssist', 'Handbrake assist', 0, 100, 5, 0, '%'],
  ],
  Engine: [
    ['power', 'Engine power', 25, 250, 5, 100, '%'],
    ['torque', 'Peak torque', 180, 550, 5, 340, ' Nm'],
    ['peakRpm', 'Torque peak', 2500, 4500, 50, 3500, ' rpm'],
    ['launch', 'Launch speed', 1500, 5000, 50, 3500, ' rpm'],
    ['redline', 'Redline', 6500, 8000, 50, 7000, ' rpm'],
    ['throttleRate', 'Throttle response', 1, 12, 0.5, 5, '/s'],
    ['liftRate', 'Throttle release', 1, 12, 0.5, 5, '/s'],
    ['engineBrake', 'Engine braking', 0, 90, 1, 32, ' Nm'],
    ['engineInertia', 'Engine inertia', 0.08, 0.4, 0.01, 0.16, ' kg·m²'],
    ['limiter', 'Speed limiter', 60, 320, 5, 250, ' km/h'],
    ['dragArea', 'Drag area', 0.4, 1.2, 0.01, 0.66, ' m²'],
  ],
  Gearing: [
    ['finalDrive', 'Final drive', 2.5, 4.5, 0.01, 3.2, ''],
    ['gear1', 'First gear', 3.3, 4.8, 0.01, 4.2, ''],
    ['gear2', 'Second gear', 2, 2.7, 0.01, 2.21, ''],
    ['gear3', 'Third gear', 1.4, 1.85, 0.01, 1.53, ''],
    ['gear4', 'Fourth gear', 1.06, 1.32, 0.01, 1.14, ''],
    ['gear5', 'Fifth gear', 0.7, 1, 0.01, 0.9, ''],
    ['shiftRpm', 'Upshift speed', 5200, 6200, 50, 5800, ' rpm'],
    ['downshift', 'Downshift speed', 1500, 4000, 50, 2450, ' rpm'],
    ['clutch', 'Clutch closes at throttle', 10, 100, 5, 25, '%'],
    ['shiftTime', 'Shift duration', 100, 800, 10, 400, ' ms'],
  ],
  Steering: [
    ['rate', 'Steering speed', 35, 360, 5, 120, '°/s'],
    ['returnRate', 'Return to centre', 30, 420, 5, 150, '°/s'],
    ['lock', 'Normal steering angle', 15, 45, 1, 34, '°'],
    ['ackermann', 'Ackermann steering', 0, 100, 5, 100, '%'],
    ['fade', 'Speed sensitivity', 0, 100, 1, 45, '%'],
  ],
  Tyres: [
    ['frontGrip', 'Front grip', 50, 150, 5, 100, '%'],
    ['rearGrip', 'Rear grip', 50, 150, 5, 100, '%'],
    ['peakSlip', 'Peak slip ratio', 5, 30, 1, 15, '%'],
    ['peakAngle', 'Peak slip angle', 3, 12, 0.5, 6, '°'],
    ['slideFriction', 'Sliding friction', 40, 100, 1, 70, '%'],
    ['wheelMass', 'Wheel mass', 12, 32, 1, 20, ' kg'],
    ['longRelax', 'Longitudinal relaxation', 3, 35, 1, 10, ' mm'],
    ['sideRelax', 'Lateral relaxation', 3, 35, 1, 7, ' mm'],
    ['resistance', 'Rolling resistance', 0.5, 3, 0.1, 1.2, '%'],
  ],
  Brakes: [
    ['brakeForce', 'Brake torque per side', 1500, 4000, 10, 2370, ' Nm'],
    ['brakeRate', 'Brake response', 2, 20, 1, 10, '/s'],
    ['bias', 'Front bias', 45, 80, 0.1, 62.9, '%'],
    ['handTorque', 'Handbrake torque', 0, 5000, 50, 3200, ' Nm'],
    ['abs', 'ABS', 0, 1, 1, 1, ''],
  ],
  Suspension: [
    ['frontSpring', 'Front spring', 22, 44, 0.1, 25.3, ' N/mm'],
    ['rearSpring', 'Rear spring', 22, 44, 0.1, 25.3, ' N/mm'],
    ['bump', 'Compression', 1500, 6500, 50, 3400, ' N·s/m'],
    ['rebound', 'Rebound', 2000, 8000, 50, 4600, ' N·s/m'],
    ['frontBar', 'Front anti-roll bar', 0, 40, 0.5, 23, ' N/mm'],
    ['rearBar', 'Rear anti-roll bar', 0, 40, 0.5, 18.5, ' N/mm'],
    ['rollCenter', 'Roll centre height', 0, 25, 1, 12, ' cm'],
  ],
}
const controls = Object.values(groups).flat()
export function defaultTune() {
  return Object.fromEntries(
    controls.map(([key, , , , , value]) => [key, value]),
  )
}

export function mountTuning(sim) {
  const panel = document.querySelector('#tuning')
  const nav = panel.querySelector('nav')
  const scroller = panel.querySelector('main')
  const resetGroup = panel.querySelector('#reset-group')
  const sections = new Map()
  function addGroup(name, section) {
    const button = document.createElement('button')
    button.textContent = name
    button.setAttribute('aria-controls', section.id)
    sections.set(button, section)
    button.onclick = () => {
      for (const [tab, group] of sections) {
        group.hidden = group !== section
        tab.setAttribute('aria-pressed', String(tab === button))
      }
      resetGroup.hidden = section.id === 'wheels'
      scroller.scrollTop = 0
    }
    nav.append(button)
  }
  const storageKey = 'vaidotai.tune.v3'
  let saved
  try {
    saved = JSON.parse(localStorage.getItem(storageKey))
    if (!saved) {
      saved = JSON.parse(localStorage.getItem('vaidotai.tune.v2'))
      if (saved) delete saved.driftAngle
    }
    if (!saved) {
      saved = JSON.parse(localStorage.getItem('vaidotai.tune.v1'))
      if (saved?.fade === 100) delete saved.fade
    }
  } catch {}

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(sim.tune))
    } catch {}
  }
  for (const [group, settings] of Object.entries(groups)) {
    const rows = document.createElement('section')
    rows.id = 'tune-' + group
    addGroup(group, rows)
    scroller.append(rows)
    for (const [key, name, min, max, step, value, unit] of settings) {
      const row = document.createElement('label')
      row.textContent = name
      const dial = document.createElement('input')
      const reading = document.createElement('span')
      Object.assign(dial, { type: 'range', min, max, step, id: key })
      dial.setAttribute('aria-label', name)
      function sync() {
        sim.tune[key] = dial.valueAsNumber
        reading.textContent =
          key === 'driftAngle' && dial.valueAsNumber === 0
            ? 'Off'
            : key === 'abs'
              ? dial.valueAsNumber
                ? 'On'
                : 'Off'
              : dial.value + unit
        dial.setAttribute('aria-valuetext', reading.textContent)
      }
      dial.value = Number.isFinite(saved?.[key]) ? saved[key] : value
      sync()
      dial.oninput = sync
      dial.onchange = save
      dial.ondblclick = () => {
        dial.value = value
        sync()
        save()
      }
      row.append(reading, dial)
      rows.append(row)
    }
  }
  addGroup('Wheels', panel.querySelector('#wheels'))
  nav.firstElementChild.click()
  function restore(selector) {
    const defaults = defaultTune()
    for (const input of scroller.querySelectorAll(selector)) {
      input.value = defaults[input.id]
      input.oninput()
    }
    save()
  }
  resetGroup.onclick = () => restore('section:not([hidden]) input')
  panel.querySelector('#defaults').onclick = () => restore('input')
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'KeyT') panel.open = !panel.open
    if (e.code === 'Escape') panel.open = false
  })
  const meter = Object.fromEntries(
    [...panel.querySelectorAll('header [id],aside span')].map((node) => [
      node.id,
      node,
    ]),
  )
  const rev = panel.querySelector('.rev div')
  const table = panel.querySelector('tbody')
  const wheelRows = ['Front L', 'Front R', 'Rear L', 'Rear R'].map((name) => {
    const row = table.insertRow()
    const heading = document.createElement('th')
    heading.textContent = name
    row.append(heading)
    return [row.insertCell(), row.insertCell(), row.insertCell()]
  })
  const percent = (value) => Math.round(value * 100) + '%'
  const degrees = (value) => Math.round((value * 180) / Math.PI)
  panel.hidden = false
  let nextUpdate = 0
  return () => {
    if (!panel.open || performance.now() < nextUpdate) return
    nextUpdate = performance.now() + 60
    const { x, z } = sim.body.linvel()
    meter.speed.textContent = Math.round(Math.hypot(x, z) * 3.6)
    meter.gear.textContent = sim.gear < 0 ? 'R' : sim.gear
    meter.rpm.textContent = Math.round(sim.rpm)
    const fraction = Math.min(1, sim.rpm / sim.tune.redline)
    rev.style.transform = 'scaleX(' + fraction + ')'
    rev.classList.toggle('limit', fraction > 0.92)
    const angle = degrees(sim.steer)
    meter.steer.textContent =
      (angle > 0 ? 'L ' : angle < 0 ? 'R ' : '') +
      Math.abs(angle) +
      '° / ' +
      degrees(sim.steerLimit) +
      '°'
    meter.slide.textContent = Math.round(sim.slideAngle) + '°'
    meter.gas.textContent = percent(sim.throttle)
    meter.brake.textContent = percent(sim.brake)
    meter.cut.textContent = percent(sim.tcCut)
    if (!table.closest('section').hidden) {
      sim.wheels.forEach((wheel, i) => {
        const [load, slip, state] = wheelRows[i]
        load.textContent = Math.round(wheel.load)
        slip.textContent = percent(wheel.ratio)
        state.textContent = !wheel.contact
          ? 'Air'
          : wheel.locked
            ? 'Locked'
            : wheel.abs
              ? 'ABS'
              : wheel.spinning
                ? 'Spin'
                : 'Rolling'
      })
    }
  }
}

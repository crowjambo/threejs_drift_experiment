const controls = [
  ['slideLock', 'Slide steering angle', 0, 45, 1, 32, '°'],
  ['switchRate', 'Countersteer speed', 60, 600, 10, 320, '°/s'],
  ['rate', 'Steering speed', 35, 360, 5, 120, '°/s'],
  ['returnRate', 'Return to centre', 30, 420, 5, 150, '°/s'],
  ['lock', 'Normal steering angle', 15, 45, 1, 34, '°'],
  ['fade', 'Speed sensitivity', 0, 100, 1, 45, '%'],
  ['power', 'Engine power', 25, 250, 5, 100, '%'],
  ['sidewaysGrip', 'Sideways grip', 50, 140, 5, 100, '%'],
  ['frontGrip', 'Front grip', 50, 150, 5, 100, '%'],
  ['rearGrip', 'Rear grip', 50, 150, 5, 100, '%'],
]
export function defaultTune() {
  return Object.fromEntries(
    controls.map(([key, , , , , value]) => [key, value]),
  )
}

export function mountTuning(sim) {
  const panel = document.querySelector('#tuning')
  const rows = panel.querySelector('section')
  const meter = panel.querySelector('strong')
  const storageKey = 'vaidotai.tune.v2'
  let saved
  try {
    saved = JSON.parse(localStorage.getItem(storageKey))
    if (!saved) {
      saved = JSON.parse(localStorage.getItem('vaidotai.tune.v1'))
      if (saved?.fade === 100) delete saved.fade
    }
  } catch {}
  const inputs = []
  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(sim.tune))
    } catch {}
  }
  for (const [key, name, min, max, step, value, unit] of controls) {
    const row = document.createElement('label')
    row.textContent = name
    const dial = document.createElement('input')
    const reading = document.createElement('span')
    Object.assign(dial, { type: 'range', min, max, step, id: key })
    dial.setAttribute('aria-label', name)
    function sync() {
      sim.tune[key] = dial.valueAsNumber
      reading.textContent = dial.value + unit
      dial.setAttribute('aria-valuetext', reading.textContent)
    }
    dial.value = Number.isFinite(saved?.[key]) ? saved[key] : value
    sync()
    dial.oninput = sync
    dial.onchange = save
    inputs.push(() => {
      dial.value = value
      sync()
    })
    row.append(reading, dial)
    rows.append(row)
  }
  panel.querySelector('button').onclick = () => {
    inputs.forEach((reset) => reset())
    save()
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'KeyT') panel.open = !panel.open
    if (e.code === 'Escape') panel.open = false
  })
  panel.hidden = false
  return () => {
    if (!panel.open) return
    const angle = Math.round((sim.steer * 180) / Math.PI)
    const { x, z } = sim.body.linvel()
    meter.textContent =
      Math.round(Math.hypot(x, z) * 3.6) +
      ' km/h  ·  ' +
      (angle > 0 ? 'L ' : angle < 0 ? 'R ' : '') +
      Math.abs(angle) +
      '° / ' +
      Math.round((sim.steerLimit * 180) / Math.PI) +
      '°'
  }
}

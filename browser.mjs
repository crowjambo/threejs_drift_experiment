import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const run = { runId: process.env.RUN_ID || 'browser' }
const dir = 'artifacts/' + run.runId
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal'],
})
const page = await browser.newPage({ viewport: { width: 1380, height: 840 } })
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('pageerror', (m) => errors.push(String(m)))
page.on('response', (m) => {
  if (m.status() >= 400) errors.push(m.url())
})
const read = () => page.evaluate(() => window.readDrive())
async function capture(name) {
  const data = await read()
  const pixels = await page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    const canvas = document.querySelector('canvas')
    const s = document.createElement('canvas')
    s.width = 80
    s.height = 45
    const ctx = s.getContext('2d')
    ctx.drawImage(canvas, 0, 0, 80, 45)
    const p = ctx.getImageData(0, 0, 80, 45).data
    let sum = 0,
      sq = 0
    for (let i = 0; i < p.length; i += 4) {
      sum += p[i + 1]
      sq += p[i + 1] ** 2
    }
    return { mean: sum / 3600, std: Math.sqrt(sq / 3600 - (sum / 3600) ** 2) }
  })
  console.log(name, data.speed, data.pos, data.steer, pixels)
  await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 94 })
  writeFileSync(
    dir + '/' + name + '-input.json',
    JSON.stringify(
      {
        runId: run.runId,
        mode: 'desktop',
        state: name === 'active' ? 'active-play' : name,
        viewport: page.viewportSize(),
        pixels,
        errors,
        ...data,
      },
      null,
      2,
    ),
  )
  assert.ok(pixels.std > 10)
  return data
}
try {
  await page.goto((process.env.DRIVE_URL || 'http://127.0.0.1:5198/') + '?qa')
  const button = page.getByRole('button', { name: 'Restart' })
  await button.waitFor({ timeout: 60000 })
  const spawn = await read()
  assert.ok(spawn.contacts.every(Boolean))
  assert.equal(await page.getByRole('button', { name: 'Restart' }).count(), 1)
  await page.keyboard.press('t')
  assert.equal(await page.inputValue('#fade'), '45')
  const sidewaysGrip = page.getByRole('slider', { name: 'Sideways grip' })
  assert.equal(await sidewaysGrip.inputValue(), '100')
  await sidewaysGrip.press('ArrowRight')
  assert.equal(await sidewaysGrip.getAttribute('aria-valuetext'), '105%')
  assert.equal(await page.inputValue('#slideLock'), '45')
  assert.equal(await page.inputValue('#diffLock'), '100')
  for (const id of ['driftAssist', 'traction', 'handAssist']) {
    assert.equal(await page.inputValue('#' + id), '0')
  }
  const target = page.locator('#driftAngle')
  assert.equal(await target.inputValue(), '0')
  assert.equal(await target.getAttribute('aria-valuetext'), 'Off')
  await target.press('End')
  assert.equal(await target.inputValue(), '55')
  assert.equal(await target.getAttribute('aria-valuetext'), '55°')
  await page.locator('#slideLock').press('ArrowLeft')
  assert.equal(await page.inputValue('#slideLock'), '44')
  const tab = (name) => page.getByRole('button', { name, exact: true }).click()
  assert.equal(await page.locator('#tuning input').count(), 56)
  await tab('Engine')
  await page.locator('#torque').press('ArrowRight')
  assert.equal(await page.inputValue('#torque'), '345')
  await tab('Wheels')
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#wheels td:last-child').length === 4 &&
      [...document.querySelectorAll('#wheels td:last-child')].every(
        (cell) => cell.textContent === 'Rolling',
      ),
  )
  await capture('wheels')
  await button.click()
  assert.equal(await page.inputValue('#slideLock'), '44')
  await page.reload()
  await button.waitFor()
  await page.keyboard.press('t')
  assert.equal(await page.inputValue('#slideLock'), '44')
  assert.equal(await sidewaysGrip.inputValue(), '105')
  assert.equal(await target.inputValue(), '55')
  await tab('Engine')
  assert.equal(await page.inputValue('#torque'), '345')
  await tab('Reset group')
  assert.equal(await page.inputValue('#torque'), '340')
  assert.equal(await page.inputValue('#slideLock'), '44')
  for (const name of [
    'Gearing',
    'Steering',
    'Tyres',
    'Brakes',
    'Suspension',
    'Drift',
  ]) {
    await tab(name)
    assert.ok(
      await page
        .locator('#tune-' + name + ' input')
        .first()
        .isVisible(),
    )
  }
  await page.getByText('Restore defaults').click()
  assert.equal(await sidewaysGrip.inputValue(), '100')
  assert.equal(await page.inputValue('#slideLock'), '45')
  assert.equal(await target.inputValue(), '0')
  assert.equal(await target.getAttribute('aria-valuetext'), 'Off')
  assert.equal(await page.inputValue('#fade'), '45')
  await capture('tuning')
  await page.keyboard.press('Escape')
  await page.keyboard.down('w')
  await page.waitForFunction(
    () => window.readDrive().speed > 12 && window.readDrive().pos.z < 12,
  )
  const active = await capture('active')
  assert.ok(
    active.pos.z < 12 && active.wheels.every((w) => Math.abs(w[1]) > 10),
  )
  await page.keyboard.down('Space')
  await page.waitForFunction(() => window.readDrive().slip[2] > 0.9)
  const locked = await read()
  await page.waitForTimeout(300)
  const skid = await capture('handbrake')
  assert.ok(
    skid.speed < locked.speed && skid.wheels[0][1] < locked.wheels[0][1],
  )
  for (const i of [2, 3]) assert.equal(skid.wheels[i][1], locked.wheels[i][1])
  await page.keyboard.up('Space')
  await page.waitForFunction(
    (x) => window.readDrive().wheels[2][1] < x - 1,
    skid.wheels[2][1],
  )
  await page.keyboard.down('d')
  await page.waitForFunction(() => window.readDrive().steer < -0.08)
  const turn = await capture('turn')
  assert.ok(turn.wheels[0][2] < 0 && turn.wheels[2][2] === 0)
  await page.keyboard.up('d')
  await page.keyboard.up('w')
  await page.keyboard.down('s')
  await page.waitForFunction(() => window.readDrive().speed < 3)
  await capture('brake')
  await page.waitForFunction(() => window.readDrive().speed < -0.9)
  await page.keyboard.up('s')
  await button.click()
  await page.waitForTimeout(300)
  const reset = await capture('restart')
  assert.ok(
    Math.hypot(
      ...Object.keys(reset.pos).map((k) => reset.pos[k] - spawn.pos[k]),
    ) < 0.02,
  )
  assert.ok(Math.abs(reset.speed) < 0.01 && Math.abs(reset.steer) < 1e-6)
  await page.keyboard.down('w')
  await page.waitForFunction(() => window.readDrive().speed > 4)
  await page.keyboard.down('a')
  await page.waitForFunction(() => window.readDrive().steer > 0.12)
  await page.keyboard.up('w')
  await page.keyboard.up('a')
  await button.click()
  await page.keyboard.down('a')
  await page.keyboard.down('w')
  await page.waitForFunction(() => window.readDrive().effects.smoke > 55)
  await page.waitForTimeout(2100)
  const slide = await capture('slide')
  assert.ok(
    slide.steer > 0 &&
      slide.effects.marks > 30 &&
      slide.slip[2] > 0.8 &&
      Math.abs(slide.wheels[2][1]) > Math.abs(slide.wheels[0][1]) + 30,
  )
  await page.keyboard.up('a')
  await page.keyboard.up('w')
  await page.waitForFunction(() => window.readDrive().effects.smoke === 0)
  const coast = await capture('coast')
  assert.equal(coast.steer, 0)
  assert.ok(coast.effects.marks >= slide.effects.marks)
  await button.click()
  assert.deepEqual((await read()).effects, { smoke: 0, marks: 0 })
  await page.setViewportSize({ width: 980, height: 600 })
  await page.waitForTimeout(300)
  await capture('compact')
  await page.locator('summary').click()
  await capture('compact-tuning')
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  console.log('Errors', errors)
  await browser.close()
}

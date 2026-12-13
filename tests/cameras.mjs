import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const out = process.env.LIVEN_OUT || 'output/v2/cameras'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.LIVEN_BROWSER || 'chrome' })
const errors = [],
  shots = {}
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  const url = new URL(process.env.LIVEN_URL || pathToFileURL('dist/index.html').href)
  url.search = '?check=manual'
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) {
      errors.push(m.text().slice(0, 650))
      console.log(m.text().slice(0, 650))
    }
  })
  const wait = async (view) =>
    page.waitForFunction(
      (view) => {
        const t = document.getElementById('telemetry')?.textContent
        return t && JSON.parse(t).camera === view
      },
      view,
      { timeout: 7500 },
    )
  const capture = async (name) => {
    await page.waitForTimeout(220)
    const s = (shots[name] = await page.evaluate(() =>
      JSON.parse(document.querySelector('#telemetry').textContent),
    ))
    await page.screenshot({ path: out + '/' + name + '.png' })
    console.log(name, s.s, s.camera, s.view, s.seat, s.mirror, s.fps)
  }
  await page.goto(url.href)
  await page.waitForSelector('#ignite', { timeout: 10000 })
  await page.waitForTimeout(500)
  await capture('cover')
  await page.locator('#ignite').click()
  await page.waitForFunction(() => document.body.dataset.view === 'racing')
  await capture('chase')
  await page.keyboard.press('KeyC')
  await wait('hood')
  await capture('hood')
  await page.keyboard.press('KeyC')
  await wait('cabin')
  await capture('cabin')
  assert.equal(await page.locator('#speedometer').isVisible(), false)
  if (!process.argv.includes('--quick')) {
    for (const [label, v] of [
      ['low', '0'],
      ['high', '100'],
      ['normal', '50'],
    ]) {
      await page.keyboard.press('Escape')
      await page.locator('#pauseScreen [data-act=settings]').click()
      if (!(await page.locator('#seatHeight').isVisible()))
        await page.locator('#cameraOptions summary').click()
      for (const id of ['seatHeight', 'seatDepth']) await page.locator('#' + id).fill(v)
      await page.locator('#panel .panel-top [data-act=close]').click()
      await page.locator('[data-act=resume]').click()
      await wait('cabin')
      await capture(label)
    }
    assert.ok(
      Math.abs(shots.high.eye[1] - shots.low.eye[1] - 0.09) < 0.002 &&
        Math.abs(shots.high.eye[2] - shots.low.eye[2] - 0.18) < 0.002,
    )
    for (const [width, height] of [
      [1440, 900],
      [1366, 768],
      [844, 390],
      [740, 360],
    ]) {
      await page.setViewportSize({ width, height })
      await capture(width + 'x' + height)
    }
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.keyboard.down('KeyB')
    await wait('back')
    await capture('back')
    await page.keyboard.up('KeyB')
    await wait('cabin')
    await page.keyboard.down('KeyA')
    await capture('left')
    await page.keyboard.up('KeyA')
    await page.keyboard.down('KeyD')
    await capture('right')
    await page.keyboard.up('KeyD')
    assert.ok(shots.left.wheel > 1 && shots.right.wheel < -1 && shots.right.mirror > shots.low.mirror)
    await page.keyboard.press('KeyC')
    await wait('behind')
    assert.equal(await page.locator('#speedometer').isVisible(), true)
  }
  await writeFile(out + '/state.json', JSON.stringify({ shots, errors }, null, 2))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

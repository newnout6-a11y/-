import { launchGame } from './support/game.mjs'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'

const params = new Set(process.argv.slice(2))
const quick = params.has('--fast')
const losing = params.has('--lose')
const root = process.env.LIVEN_OUT || 'output/v2/' + (quick ? 'fast-' : 'live-') + (losing ? 'loss' : 'race')
await mkdir(root, { recursive: true })
const executable = process.env.LIVEN_BROWSER || 'chrome'
const {browser,url,close} = await launchGame()
const errors = []
const screenshots = []
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.stack?.slice(0, 1300)))
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') errors.push(msg.text().slice(0, 1100))
  })
  const data = () => page.locator('#telemetry').evaluate((el) => JSON.parse(el.textContent))
  const state = async (phase) =>
    page.waitForFunction(
      (view) => {
        const raw = document.getElementById('telemetry')?.textContent
        if (!raw || document.body.dataset.view !== view) return false
        const state = JSON.parse(raw)
        return view === (state.paused ? 'paused' : state.phase)
      },
      phase,
      { timeout: 20000 },
    )

  url.search = new URLSearchParams({
    check: 'pilot',
    pace: losing ? '.87' : '1',
    rate: quick ? '8' : '1',
  }).toString()
  const sha256 = createHash('sha256')
    .update(await readFile((process.env.LIVEN_DIST||'dist')+'/index.html'))
    .digest('hex')
  const capture = async (name) => {
    const stats = await data()
    // Encoding a large PNG can take longer than a whole sector at 8x.
    // Only keep stills from stationary scenes in the fast regression run.
    const photo = !quick || ['menu', 'finish', 'trial-finish'].includes(name)
    if (photo) await page.screenshot({ path: root + '/' + name + '.png', timeout: 10000 })
    screenshots.push({ name, photo, ...stats })
    console.log(
      name,
      stats.t.toFixed(2),
      stats.s.toFixed(0) + 'm',
      stats.rank + '/'+(stats.opponents.length+1),
      stats.fps.toFixed(1) + ' fps',
      stats.width + 'x' + stats.height,
      'Q' + stats.quality,
    )
  }
  // Count rAF intervals in the player. The harness reads telemetry and sends inputs only.
  await page.addInitScript(() => {
    let start = 0
    const timings = [],
      sizes = {}
    window.frameLog = { timings, sizes }
    function measure(t) {
      if (document.body?.dataset.view === 'racing') {
        const canvas = document.querySelector('#world')
        if (start) {
          timings.push(t - start)
          const size = canvas.width + 'x' + canvas.height
          sizes[size] = (sizes[size] || 0) + 1
        }
        start = t
      } else start = 0
      requestAnimationFrame(measure)
    }
    requestAnimationFrame(measure)
  })
  await page.goto(url.href)
  await state('menu')
  const renderer = await page.locator('#telemetry').getAttribute('data-renderer')
  const track = JSON.parse(await page.locator('#telemetry').getAttribute('data-track'))
  console.log({ renderer, executable, version: browser.version(), sha256 })
  await page.evaluate(() => document.fonts.ready)
  await capture('menu')
  const trackButton = page.locator('#ignite')
  const rect = await trackButton.boundingBox()
  const x = rect.x + rect.height * 0.5,
    y = rect.y + rect.height * 0.5
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + rect.width * 0.45, y, { steps: 18 })
  await capture('ignition')
  await page.mouse.move(rect.x + rect.width - rect.height * 0.5, y, { steps: 15 })
  await page.mouse.up()
  await state('intro')
  await page.waitForTimeout(740)
  await capture('transition')
  await state('countdown')
  await capture('countdown')
  await state('racing')
  const getTime = () => page.evaluate(() => performance.now())
  const raceStart = await getTime()
  const reach = async (s) =>
    page.waitForFunction((d) => JSON.parse(document.querySelector('#telemetry').textContent).s >= d, s, {
      timeout: 145000,
      polling: quick ? 'raf' : 65,
    })
  const press = (key) => page.keyboard.press(key)
  const at = async (s, what) => {
    await reach(s)
    await capture(what)
  }
  await at(20, 'start')
  await at(112, 'quay')
  if (!quick) {
    await press('Escape')
    await state('paused')
    await capture('pause')
    const paused = await data()
    await page.waitForTimeout(400)
    assert.equal((await data()).t, paused.t)
    await press('Escape')
    await state('racing')
  }
  await at(265, 'bend')
  await at(448, 'bridge')
  await press('c')
  await at(571, 'wiper')
  if (!quick) {
    await page.waitForTimeout(290)
    await capture('wiper-next')
  }
  await at(694, 'glass')
  await press('c')
  await at(999, 'viaduct')
  await at(track.ENTRY - 39, 'portal')
  await at(track.ENTRY + 63, 'tunnel')
  assert.equal(screenshots.at(-1).camera,'cabin')
  await at(track.EXIT - 39, 'exit-glass')
  await at(track.EXIT + 8, 'out-glass')
  if (!quick) {
    assert.equal(screenshots.find((x) => x.name === 'exit-glass').drops, 0)
    assert.ok(screenshots.at(-1).drops > 0)
  }
  await press('c')
  await at(track.EXIT + 48, 'braking')
  await at(track.HAIRPIN - 36, 'pool')
  await at(track.HAIRPIN + 34, 'hairpin')
  await at(1899, 'terminal')
  await at(2018, 'gantry')
  await at(2137, 'ship')
  await at(track.LENGTH - 520, 'docks')
  await at(track.LENGTH - 101, 'straight')
  await at(track.LENGTH + 9, 'lap-two')
  await at(track.LENGTH + track.EXIT + 19, 'exit')
  await at(track.LENGTH * 2 + 9, 'lap-three')
  await at(track.LENGTH * 3 - 122, 'last-bend')
  await page.waitForFunction(() => document.body.dataset.view === 'finish', null, { timeout: 45000 })
  const elapsed = ((await getTime()) - raceStart) / 1000
  await capture('finish')
  const stats = await data()
  const result = await page.locator('#finish').innerText()
  const frameLog = await page.evaluate(() => window.frameLog)
  const sorted = [...frameLog.timings].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length * 0.5)]
  const p95 = sorted[Math.floor(sorted.length * 0.95)]
  const frames = sorted.length,
    fps = (1000 * frames) / sorted.reduce((a, b) => a + b, 0)
  const report = {
    sha256,
    renderer,
    browser: browser.version(),
    url: url.search,
    elapsed,
    frames,
    fps,
    median,
    p95,
    sizes: frameLog.sizes,
    result,
    stats,
    errors,
    screenshots,
  }
  console.log({ frames, fps, median, p95, sizes: report.sizes, result, errors: errors.slice(0, 3) })
  await writeFile(root + '/drive.json', JSON.stringify(report, null, 2))
  assert.equal(stats.lap, 3)
  assert.equal(stats.phase, 'finish')
  assert.equal(stats.record, Math.min(...stats.times.filter((_,i)=>stats.valid[i])))
  assert.equal(stats.rank === 1, !losing)
  assert.equal(stats.rank, losing ? 4 : 1)
  assert.ok(result.toLowerCase().includes(losing ? 'position 4 of 4' : 'victory'))
  if (!quick) {
    await page.setViewportSize({ width: 640, height: 320 })
    await page.waitForTimeout(180)
    await capture('finish-small')
    const safe = await page.locator('#finish').evaluate((f) =>
      [...f.querySelectorAll('button,.board,.row,.results,h2')].every((node) => {
        const b = node.getBoundingClientRect()
        return b.x >= 0 && b.right <= innerWidth && b.y >= 0 && b.bottom <= innerHeight
      }),
    )
    assert.ok(safe, 'All finish actions, results and standings must fit at 640 × 320')
    await page.setViewportSize({ width: 1920, height: 1080 })
  }
  await page.getByRole('button', { name: 'Race again' }).click()
  await state('racing')
  assert.ok((await data()).t < 3)
  await press('Escape')
  await page.getByRole('button', { name: 'Main menu' }).click()
  await state('menu')
  await page.reload()
  await state('menu')
  assert.equal((await data()).record, stats.record)
  await page.click('#modes a[href*="/events/"]')
  await page.click('[data-event=trial]')
  await page.click('#go')
  await state('countdown')
  assert.equal((await data()).record,null,'ring records are independent of time trials')
  await state('racing')
  await page.waitForFunction(() => JSON.parse(document.getElementById('telemetry').textContent).ghost,null,{timeout:155000})
  await capture('ghost')
  assert.equal((await data()).opponents.length, 0)
  assert.ok(screenshots.at(-1).ghost)
  await at(track.LENGTH+97, 'chasing')
  assert.ok(await page.locator('#split').isVisible())
  report.trial = { split: await page.locator('#split').innerText(), saved: (await data()).record }
  if (quick) {
    await page.waitForFunction(() => document.body.dataset.view === 'finish', null, { timeout: 95000 })
    await capture('trial-finish')
    const solo = await data()
    assert.equal(solo.lap, 3)
    assert.equal(solo.opponents.length, 0)
    assert.equal(await page.locator('#lapRows tr').count(), 3)
    assert.equal(await page.locator('#rows .row').count(), 0)
    assert.equal(solo.record, Math.min(...solo.times.filter((_,i)=>solo.valid[i])))
    report.trial.finished = solo.times
    await page.keyboard.press('Enter')
    await state('racing')
    assert.equal((await data()).lap, 0)
  }
  await writeFile(root + '/drive.json', JSON.stringify(report, null, 2))
  assert.deepEqual(errors, [])
  console.log('Finish, restart, record reload and time trial with recorded ghost passed.')
} catch (e) {
  console.error(errors.slice(0, 3))
  throw e
} finally {
  await close()
}

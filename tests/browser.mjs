import { launchGame } from './support/game.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const out = process.env.LIVEN_OUT || 'output/v2/controls'
await mkdir(out, { recursive: true })
const errors = [],
  checks = [],
  observations = {}
const sha256 = createHash('sha256')
  .update(await readFile((process.env.LIVEN_DIST||'dist')+'/index.html'))
  .digest('hex')
const {browser,url,close} = await launchGame()

url.search = '?check=manual'
function ok(name, condition) {
  assert.ok(condition, name)
  checks.push(name)
  console.log('PASS', name)
}
function monitor(page) {
  page.on('pageerror', (e) => errors.push(e.stack?.slice(0, 1000)))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 1100))
  })
  page.on('request', (req) => {
    if (req.url().startsWith('http') && new URL(req.url()).origin !== url.origin)
      errors.push('External request ' + req.url())
  })
  page.setDefaultTimeout(9000)
  return {
    status: async () => JSON.parse(await page.locator('#telemetry').textContent()),
    // The button can change the DOM immediately. Wait for the first rendered
    // frame of that state before reading its clock, inputs or audio levels.
    view: async (name) =>
      page.waitForFunction(
        (view) => {
          const raw = document.getElementById('telemetry')?.textContent
          if (!raw || document.body.dataset.view !== view) return false
          const state = JSON.parse(raw)
          return view === (state.paused ? 'paused' : state.phase)
        },
        name,
        { timeout: 16000 },
      ),
    shot: async (name) => page.screenshot({ path: out + '/' + name + '.png' }),
    click: async (act) => page.locator('[data-act="' + act + '"]:visible').click(),
    when: async (key, value) =>
      page.waitForFunction(
        ([k, v]) => JSON.parse(document.querySelector('#telemetry').textContent)[k] === v,
        [key, value],
      ),
  }
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  const { status, view, shot, click, when } = monitor(page)
  await page.goto(url.href)
  await view('menu')
  await page.evaluate(() => document.fonts.ready)
  await shot('menu')
  ok('WebGL canvas and initial menu', (await status()).view === 'cover')
  const licenses = await page.evaluate(async()=> (await fetch('/licenses.txt')).text())
  ok(
    'The HTTP build serves licences for the runtime, WebSocket and fonts',
    ['Dimforge EURL', 'three.js authors', 'Archivo Project Authors', 'Barlow Project Authors', 'DM Mono Project Authors','Luigi Pinca'].every((s) =>
      licenses.includes(s),
    ),
  )
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await page.keyboard.press('f')
    await page.waitForFunction(() => document.fullscreenElement)
    await page.keyboard.press('f')
    await page.waitForFunction(() => !document.fullscreenElement)
    ok('F enters and leaves fullscreen', true)
  }
  const rect = await page.locator('#ignite').boundingBox()
  await page.mouse.move(rect.x + 25, rect.y + 28)
  await page.mouse.down()
  await page.mouse.move(rect.x + 135, rect.y + 28, { steps: 10 })
  await page.mouse.up()
  await view('menu')
  ok('Cancelled slide remains on the cover', (await status()).phase === 'menu')
  await click('settings')
  await shot('settings')
  await page.locator('#reduced').check()
  await page.locator('#fps').check()
  await page.locator('#volume').fill('32')
  await page.locator('#density').fill('64')
  await page.locator('#quality').selectOption('low')
  await page.locator('#difficulty').selectOption('0')
  await page.locator('#camSelect').selectOption('cabin')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.reload()
  await view('menu')
  await click('settings')
  ok(
    'Volume and graphics survive reload',
    (await page.locator('#volume').inputValue()) === '32' &&
      (await page.locator('#density').inputValue()) === '64' &&
      (await page.locator('#reduced').isChecked()) &&
      (await page.locator('#difficulty').inputValue()) === '0' &&
      (await status()).quality === 0 && (await page.locator('#camSelect').inputValue())==='cabin',
  )
  await page.locator('#quality').selectOption('auto')
  await page.locator('#camSelect').selectOption('behind')
  await page.keyboard.press('Escape')
  await click('help')
  await shot('help')
  await page.getByRole('button', { name: 'Got it' }).click()
  await page.locator('#ignite').click()
  await view('intro')
  await view('countdown')
  // Ask Chrome to deliver the Russian glyph and the physical key together.
  const cdp = await page.context().newCDPSession(page)
  const key = (type, code, glyph) => cdp.send('Input.dispatchKeyEvent', { type, code, key: glyph })
  await key('keyDown', 'KeyW', 'ц')
  await view('racing')
  await page.waitForFunction(() => JSON.parse(document.querySelector('#telemetry').textContent).v > 13)
  const forward = await status()
  ok('Russian physical W accelerates', forward.keys.includes('KeyW') && forward.v > 13)
  ok('Audio graph sends a nonzero signal', forward.level > 0 && forward.audio === 'running')
  observations.running = forward
  await key('keyDown', 'KeyA', 'ф')
  await page.waitForTimeout(364)
  await key('keyUp', 'KeyA', 'ф')
  await page.waitForTimeout(280)
  ok('Russian physical A steers left', (await status()).d < forward.d - 0.15)
  await key('keyDown', 'KeyC', 'с')
  await key('keyUp', 'KeyC', 'с')
  await when('view', 'glass')
  await shot('cab')
  await page.keyboard.down('Space')
  await page.waitForTimeout(140)
  ok('Handbrake and gas can be held together', (await status()).keys.includes('Space'))
  await page.keyboard.up('Space')
  await page.keyboard.press('Escape')
  await view('paused')
  await when('audio', 'suspended')
  const stopped = await status()
  await page.waitForTimeout(310)
  const still = await status()
  ok(
    'Esc freezes time, position and audio and resets the keys',
    stopped.paused &&
      stopped.t === still.t &&
      stopped.s === still.s &&
      stopped.level === 0 &&
      stopped.keys.length === 0,
  )
  ok(
    'Esc freezes rain, wiper and spray',
    still.drops === stopped.drops && still.blade === stopped.blade && still.wake === stopped.wake,
  )
  observations.paused = stopped
  await key('keyUp', 'KeyW', 'ц')
  await page.keyboard.press('Escape')
  await view('racing')
  await when('audio', 'running')
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'ц', autoRepeat: true })
  await page.waitForTimeout(75)
  ok('A repeated key after resume cannot resurrect cleared input', !(await status()).keys.includes('KeyW'))
  await key('keyUp', 'KeyW', 'ц')
  const before = await status()
  await key('keyDown', 'KeyR', 'к')
  await key('keyUp', 'KeyR', 'к')
  await page.waitForTimeout(160)
  const after = await status()
  ok(
    'Recovery loses distance and stops on the course',
    after.s < before.s - 0.1 && Math.abs(after.d) < 0.1 && after.v < 0.4,
  )
  observations.returned = after
  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(520)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await view('paused')
  await when('audio', 'suspended')
  const blurred = await status()
  await page.keyboard.up('ArrowUp')
  ok('Window blur pauses and clears held keys', blurred.paused && !blurred.keys.length)
  await click('restart')
  await view('racing')
  const fresh = await status()
  observations.restart = fresh
  ok('Instant restart with no countdown', fresh.t < 1 && fresh.s < 0 && fresh.lap === 0 && !fresh.keys.length)
  await page.keyboard.press('m')
  await page.waitForTimeout(540)
  ok(
    'Mute silences the running master output',
    (await status()).level < 0.0008 && (await status()).audio === 'running',
  )
  await page.keyboard.press('m')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(1780)
  ok('Reverse travel shows warning', (await status()).s < -13 && (await page.locator('#notice').isVisible()))
  await shot('reverse')
  await page.keyboard.up('ArrowDown')
  await click('pause')
  await click('menu')
  await view('menu')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(390)
  await shot('portrait')
  const hit = await page.locator('#ignite').boundingBox()
  ok('Portrait cover is usable', hit.x >= 0 && hit.x + hit.width < 391 && hit.y + hit.height < 844)
  await page.close()

  const mobile = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  const m = monitor(mobile)
  await mobile.goto(url.href)
  await m.view('menu')
  await mobile.evaluate(() => document.fonts.ready)
  await m.shot('mobile')
  await m.click('settings')
  await m.shot('mobile-settings')
  await mobile.getByRole('button', { name: 'Done' }).tap()
  await mobile.locator('#ignite').tap()
  await m.view('countdown')
  const left = await mobile.locator('#wheel').boundingBox()
  left.x -= left.width*.29
  const gas = await mobile.locator('#gas').boundingBox()
  const brake = await mobile.locator('#brake').boundingBox()
  const pt = (b, id) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2, id })
  const touch = await mobile.context().newCDPSession(mobile)
  const send = (type, ...touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints })
  await send('touchStart', pt(gas, 1))
  await m.view('racing')
  await mobile.waitForTimeout(1870)
  const d = await m.status()
  await send('touchStart', pt(gas, 1), pt(left, 2))
  await mobile.waitForTimeout(335)
  const both = await m.status()
  await m.shot('mobile-drive')
  ok(
    'Simultaneous steering and gas from two actual touch points',
    both.fingers === 2 && both.v > d.v && both.d < d.d,
  )
  ok('Partial touch has a proportional steering axis',both.controls.steer<-.4&&both.controls.steer>-.9)
  await send('touchMove',pt(gas,1),pt({...left,x:left.x+left.width*.64},2))
  await mobile.waitForFunction(()=>JSON.parse(document.querySelector('#telemetry').textContent).controls.steer>.5)
  await send('touchEnd')
  await send('touchStart', pt(brake, 3), pt(left, 4))
  await mobile.waitForTimeout(347)
  const braking = await m.status()
  ok('Brake with steer', braking.fingers === 2 && braking.v < both.v)
  observations.mobile = { d, both, braking }
  await send('touchEnd')
  await m.when('fingers', 0)
  await m.click('pause')
  await m.shot('mobile-paused')
  await m.click('menu')
  await m.view('menu')
  await mobile.setViewportSize({ width: 640, height: 320 })
  await mobile.waitForTimeout(300)
  await m.shot('small')
  await m.click('help')
  await m.shot('small-help')
  const fits = () => mobile.locator('#panel').evaluate(p => {
    const r=p.getBoundingClientRect()
    return r.x>=0&&r.y>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&p.scrollWidth<=p.clientWidth+1
  })
  ok('640x320 help stays inside the viewport', await fits())
  await mobile.getByRole('button', { name: 'Got it' }).tap()
  await m.click('settings')
  await m.shot('small-settings')
  ok('640x320 settings have no horizontal overflow', await fits())
  await mobile.getByRole('button', { name: 'Done' }).tap()
  await m.view('menu')
  await mobile.close()
  ok('No browser warnings, errors or external requests', !errors.length)
} finally {
  await writeFile(
    out + '/checks.json',
    JSON.stringify({ sha256, browser: browser.version(), checks, observations, errors }, null, 2),
  )
  if (errors.length) console.error(errors.slice(0, 4))
  await close()
}

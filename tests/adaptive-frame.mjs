/**
 * Regression test for a black frame when auto quality calls setSize().
 * Build first; then run node tests/adaptive-frame.mjs. Requires a freshly
 * launched Chromium. Uses the real quality controller, game renderer, loaded
 * meshes and shaders. Only animation timestamps are advanced to mimic a slow
 * device. Reads pixels at the end of the resize frame, NOT one frame later.
 */
import assert from 'node:assert/strict'
import { browserOptions, launchGame, watch } from './support/game.mjs'

if (process.env.LIVEN_CHROME_PATH) {
  delete browserOptions.channel
  browserOptions.executablePath = process.env.LIVEN_CHROME_PATH
}
if (process.env.LIVEN_SOFTWARE === '1')
  browserOptions.args.push('--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage')

const app = await launchGame()
const errors = []
const regressed = []
try {
  for (const route of ['', 'garage/']) {
    const page = await app.browser.newPage({ viewport: { width: 512, height: 320 } })
    watch(page, errors)
    await page.addInitScript(() => {
      const raf = requestAnimationFrame.bind(window)
      const result = window.resizeFrames = []
      let last = -1, virtual = performance.now()
      window.requestAnimationFrame = callback => raf(now => {
        if (now !== last) {
          last = now
          virtual += 380
        }
        const canvas = document.querySelector('#world, #garage-canvas')
        const ready = canvas && (canvas.dataset.report || document.getElementById('telemetry')?.textContent)
        if (!ready) return callback(virtual)
        const observer = new MutationObserver(() => {})
        observer.observe(canvas, { attributes: true, attributeFilter: ['width', 'height'] })
        const before = canvas.width
        callback(virtual)
        const changed = observer.takeRecords().length !== 0
        observer.disconnect()
        if (!changed) return
        const gl = canvas.getContext('webgl2')
        let brightest = 0
        const pixel = new Uint8Array(4)
        for (const x of [.20, .50, .75]) for (const y of [.35, .58, .72]) {
          gl.readPixels(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1,
            gl.RGBA, gl.UNSIGNED_BYTE, pixel)
          brightest = Math.max(brightest, pixel[0], pixel[1], pixel[2])
        }
        result.push({ before, after: canvas.width, brightest })
      })
    })
    await page.goto(app.url + route + '?check=manual', { waitUntil: 'domcontentloaded', timeout: 60000 })
    await page.waitForFunction(() => window.resizeFrames?.some(f => f.after < f.before),
      null, { polling: 180, timeout: 240000 })
    const frames = await page.evaluate(() => window.resizeFrames)
    console.log(route || 'menu', JSON.stringify(frames))
    if (frames.some(f => f.brightest < 8)) regressed.push(route || 'menu')
    await page.close()
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(regressed, [], 'Black WebGL frame after adaptive quality change')
} finally {
  await app.close()
}

import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const out = 'output/playwright/optics'
await mkdir(out, { recursive: true })
const url = new URL(process.env.LIVEN_URL || pathToFileURL('dist/index.html').href)
url.search = '?check=manual'
const sha256 = createHash('sha256')
  .update(await readFile('dist/index.html'))
  .digest('hex')
const browser = await chromium.launch({ channel: process.env.LIVEN_BROWSER || 'chrome', headless: true })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  // Test-only A/B rendering. Read a finished frame, repeat just the final
  // full-screen pass with the chosen optical effect disabled and restore it.
  // The two images use the very same camera, timestamp and scene textures.
  await page.addInitScript(() => {
    const prototype = WebGL2RenderingContext.prototype
    const draw = prototype.drawElements
    let previous, previousBare, source
    window.opticalSamples = []
    prototype.drawElements = function (...args) {
      draw.apply(this, args)
      const request = window.opticalRequest
      if (!request || this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) !== null) return
      const program = this.getParameter(this.CURRENT_PROGRAM)
      const loc = (name) => this.getUniformLocation(program, name)
      const image = loc('image'),
        amount = loc('amount'),
        lens = loc('lens')
      if (!image || !amount || !lens) return
      const get = (name) => this.getUniform(program, name)
      const active = this.getParameter(this.ACTIVE_TEXTURE)
      this.activeTexture(this.TEXTURE0 + get(image))
      const main = this.getParameter(this.TEXTURE_BINDING_2D)
      this.activeTexture(active)
      const width = this.drawingBufferWidth,
        height = this.drawingBufferHeight
      const read = () => {
        const pixels = new Uint8Array(width * height * 4)
        this.readPixels(0, 0, width, height, this.RGBA, this.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const wet = read(),
        power = get(amount),
        shape = get(lens)
      const key = request === 'slider' ? lens : amount
      if (key === lens) this.uniform4f(key, 0, 0, 0, 0)
      else this.uniform1f(key, 0)
      draw.apply(this, args)
      const bare = read()
      if (key === lens) this.uniform4fv(key, shape)
      else this.uniform1f(key, power)
      draw.apply(this, args)

      let changed = 0,
        moved = 0,
        waterOverMotion = 0,
        outsideLens = 0
      for (let i = 0; i < wet.length; i += 4) {
        const difference = (a, b) =>
          Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
        const visible = difference(wet, bare) > 8
        const moving = previous && difference(bare, previousBare) > 28
        if (visible) {
          changed++
          if (request === 'slider') {
            const x = ((i / 4) % width) + 0.5,
              y = height - Math.floor(i / 4 / width) - 0.5
            if (Math.hypot(x - shape[0], y - shape[1]) > shape[2] + 1) outsideLens++
          }
        }
        if (moving) {
          moved++
          if (visible && difference(wet, previous) > 28) waterOverMotion++
        }
      }
      const code = this.getAttachedShaders(program)
        .map((s) => this.getShaderSource(s))
        .join('\n')
      const sceneLookup = /texture2D\(image,through\)/.test(code) && /focus\(uv\)/.test(code)
      window.opticalSamples.push({
        request,
        changed,
        moved,
        waterOverMotion,
        outsideLens,
        width,
        height,
        sceneLookup,
        bound: !!main,
        shared: source === main,
        wiper: get(loc('blade'))[2],
      })
      source = main
      previous = wet
      previousBare = bare
      window.opticalRequest = null
    }
  })
  await page.goto(url.href)
  await page.locator('body[data-view="menu"]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const measure = async (name) => {
    await page.evaluate((v) => {
      window.opticalRequest = v
    }, name)
    await page.waitForFunction(() => window.opticalRequest === null, undefined, { timeout: 7000 })
    return page.evaluate(() => window.opticalSamples.at(-1))
  }
  await page.waitForTimeout(600)
  const slider = await measure('slider')
  assert.ok(slider.changed > 500 && slider.outsideLens === 0, JSON.stringify(slider))
  await page.keyboard.press('Enter')
  await page.locator('body[data-view="countdown"]').waitFor()
  await page.keyboard.press('c')
  await page.keyboard.down('w')
  await page.locator('body[data-view="racing"]').waitFor()
  await page.waitForFunction(() => JSON.parse(document.querySelector('#telemetry').textContent).v > 15)
  await measure('glass')
  await page.waitForTimeout(375)
  const second = await measure('glass')
  await page.keyboard.up('w')
  const samples = await page.evaluate(() => window.opticalSamples)
  console.log(samples)
  await writeFile(out + '/proof.json', JSON.stringify({ sha256, samples, errors }, null, 2))
  assert.ok(samples.every((x) => x.bound && x.sceneLookup && x.changed > 500))
  assert.ok(second.shared && second.moved > 50000 && second.waterOverMotion > 200)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

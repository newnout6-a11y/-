import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const out = 'output/playwright/boot'
await mkdir(out, { recursive: true })
const hash = (data) => createHash('sha256').update(data).digest('hex')
const expected = hash(await readFile('dist/index.html'))
const browser = await chromium.launch({ channel: process.env.LIVEN_BROWSER || 'chrome', headless: true })
const targets = process.argv.slice(2)
if (!targets.length) targets.push('dist/index.html')
try {
  for (const input of targets) {
    const url = input.startsWith('http') ? new URL(input) : pathToFileURL(input)
    const file = url.protocol === 'file:'
    const label = file ? (input.includes('dist') ? 'standalone' : 'archive') : 'preview'
    const errors = [],
      requests = []
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, offline: file })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') errors.push(msg.text().slice(0, 400))
    })
    page.on('request', (r) => {
      if (!r.url().startsWith('data:') && !r.url().startsWith('blob:')) requests.push(r.url())
    })
    const response = await page.goto(url.href)
    if (!file) assert.equal(response.status(), 200)
    const sha256 = hash(file ? await readFile(url) : await response.body())
    assert.equal(sha256, expected, 'Launch the current production build')
    await page.locator('body[data-view="menu"]').waitFor()
    await page.locator('#boot').waitFor({ state: 'hidden' })
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('#telemetry').count(), 0)
    await page.screenshot({ path: out + '/' + label + '-menu.png' })
    await page.keyboard.press('Enter')
    await page.locator('body[data-view="countdown"]').waitFor()
    await page.keyboard.down('ArrowUp')
    await page.locator('body[data-view="racing"]').waitFor()
    await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 42, null, {
      timeout: 12000,
    })
    const speed = Number(await page.locator('#speed').textContent())
    await page.keyboard.up('ArrowUp')
    await page.keyboard.press('Escape')
    await page.locator('body[data-view="paused"]').waitFor()
    await page.locator('[data-act="resume"]').click()
    await page.locator('body[data-view="racing"]').waitFor()
    await page.screenshot({ path: out + '/' + label + '-game.png' })
    assert.deepEqual(requests, [url.href])
    assert.deepEqual(errors, [])
    await writeFile(
      out + '/' + label + '.json',
      JSON.stringify(
        { sha256, offline: file, version: browser.version(), speed, requests: requests.length, errors },
        null,
        2,
      ),
    )
    console.log('PASS', label, sha256, 'offline', file, 'km/h', speed, 'documents', requests.length)
    await page.close()
  }
} finally {
  await browser.close()
}

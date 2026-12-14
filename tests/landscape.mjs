import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { withGame, watch, waitValue } from './support/game.mjs'

const out = process.env.LIVEN_OUT || 'output/v2/landscape'
await mkdir(out, { recursive: true })
const errors = [], sizes = []
await withGame(async (browser, base) => {
  const p = await browser.newPage({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  })
  watch(p, errors)
  p.setDefaultTimeout(15000)
  for (const [width, height] of [[844, 390], [640, 320]]) {
    await p.setViewportSize({ width, height })
    const capture = async (name, controls) => {
      await p.evaluate(() => document.fonts.ready)
      const layout = await p.evaluate((selectors) => ({
        document: document.documentElement.scrollWidth,
        viewport: innerWidth,
        controls: selectors.map(s => {
          const el = document.querySelector(s)
          if (!el) throw Error(s)
          const { x, y, width: w, height: h } = el.getBoundingClientRect()
          return { s, x, y, w, h }
        }),
      }), controls)
      sizes.push({ name, width, height, ...layout })
      await p.screenshot({ path: out + '/' + width + '-' + name + '.png', scale: 'css' })
    }
    await p.goto(base + 'garage/?check=manual')
    await p.locator('#bayLoading').waitFor({ state: 'hidden' })
    await p.locator('[data-car=briz]').tap()
    await p.waitForTimeout(450)
    await capture('garage', ['[data-car=briz]', '#enterCabin', '#testDrive', '#colors'])
    await p.locator('#enterCabin').tap()
    await p.waitForTimeout(550)
    await capture('cabin', ['#leaveCabin'])
    await p.locator('#leaveCabin').tap()
    await p.locator('header a[href*="/events/"]').tap()
    await p.locator('[data-event=sprint]').tap()
    await capture('events', ['#go', '[data-event=sprint]', '#eventStats'])
    await p.locator('header a[href*="/profile/"]').tap()
    await p.locator('#history').waitFor()
    await capture('profile', ['#history', '#importLegacy summary, details summary'])
    await p.locator('header a[href*="/online/"]').tap()
    await p.locator('#create').waitFor()
    await capture('online', ['#nickname', '#netCar', '#code', '#create', '#join'])
    await p.locator('#create').tap()
    await p.waitForSelector('#ready:enabled')
    await capture('room', ['#ready', '#leave', '#lobbyCode'])
    await p.locator('#leave').tap()
    await p.locator('a.offline').tap()
    await p.locator('[data-event=sprint]').tap()
    await p.locator('#go').tap()
    await waitValue(p, 'phase', 'racing')
    await capture('drive', ['#wheel', '#gas', '#brake'])
  }
  await p.close()
})
await writeFile(out + '/layout.json', JSON.stringify({ sizes, errors }, null, 2))
assert.deepEqual(errors, [])
for (const { width, name, document, viewport, controls } of sizes) {
  assert.equal(viewport, width)
  assert.ok(document <= width + 1, name + ' overflows at ' + width)
  for (const { s, x, w, h } of controls)
    assert.ok(x >= -1 && x + w <= width + 1 && w > 0 && h > 0, width + ' ' + name + ' ' + s)
}
console.log('PASS', sizes.length, 'landscape views, touch navigation, lobby and sprint')

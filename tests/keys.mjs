import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
import { road, LENGTH, HAIRPIN, EXIT, BRIDGE } from '../src/simulation/track.ts'

const wrap = (x) => x - LENGTH * Math.floor(x / LENGTH)
const angle = (x) => Math.atan2(Math.sin(x), Math.cos(x))
const clamp = (v, min, max) => Math.max(min, Math.min(v, max))

// External test driver. Reads only the diagnostic output. It has no access to
// the simulation objects and can only press and release physical keys.
export function request(s, lane = 0, pace = 1) {
  const a = wrap(s.s),
    v = Math.max(0, s.forward)
  const reach = 6 + 0.54 * v
  const aim = road(s.s + reach, lane)
  const bearing = angle(Math.atan2(aim.x - s.x, aim.y - s.y) - s.h)
  const curvature = (2 * Math.sin(clamp(bearing - Math.atan2(s.u, v + 2) * 0.7, -1.54, 1.54))) / reach
  const command =
    (Math.atan(curvature * 2.66) + (curvature * v - s.yaw) * 0.031) / (Math.atan(52.4 / (v * v + 78)) + 0.006)
  let speed = 53 * pace
  for (let ds = 0; ds < 211; ds += 6) {
    const k = Math.abs(road(a + ds).k)
    if (k > 0.0025) {
      const corner = (k > 0.02 ? 18.2 : Math.sqrt(10.42 / k)) * pace
      speed = Math.min(speed, Math.sqrt(corner ** 2 + Math.max(0, ds - 7 - 0.24 * v) * 18.1))
    }
  }
  const target = speed * (1 - 0.75 * clamp((Math.abs(bearing) - 0.35) / 1, 0, 1))
  return {
    KeyA: command < -0.294,
    KeyD: command > 0.294,
    KeyS: v > target + 0.56,
    KeyW: v < target - 0.02 || target > 49,
  }
}
export async function play(
  page,
  {
    pace = 1,
    stop = 1702,
    record = () => {},
    camera = false,
    inside = false,
    lane,
    onStep,
    timeLimit = 100,
  } = {},
) {
  let last = -1,
    down = new Set(),
    count = 0,
    seen = new Set()
  const log = [],
    samples = []
  const started = Date.now()
  const send = async (code, pressed, s) => {
    if (down.has(code) === pressed) return
    if (pressed) {
      await page.keyboard.down(code)
      down.add(code)
    } else {
      await page.keyboard.up(code)
      down.delete(code)
    }
    log.push({ t: s.t, s: s.s, code, pressed })
  }
  const press = async (code, s) => {
    await send(code, true, s)
    await send(code, false, s)
  }
  while (Date.now() - started < timeLimit * 1000) {
    const s = await page.evaluate(() => {
      const v = document.getElementById('telemetry')?.textContent
      return v && JSON.parse(v)
    })
    if (!s || s.phase === 'menu' || s.phase === 'intro') {
      await page.waitForTimeout(45)
      continue
    }
    if (s.phase === 'finish' || s.s >= stop) {
      samples.push(s)
      break
    }
    if (s.paused) throw Error('unexpected pause')
    if (s.t - last > 0.058) {
      last = s.t
      const d =
        lane?.(s) ??
        (s.s < 222 ? 3.85 : s.s < 463 ? 2.85 : s.s < 880 ? -2.6 : s.s < 1150 ? 1.8 : s.s < 1640 ? -2.8 : -1.8)
      const controls = request(s, d, pace)
      if (s.phase === 'countdown') controls.KeyW = true
      if (onStep) await onStep(s, controls, press)
      for (const [code, pressed] of Object.entries(controls)) await send(code, pressed, s)
      if (camera && s.s > 880 && !seen.has('hood')) {
        seen.add('hood')
        await press('KeyC', s)
      }
      if (inside && s.s > 1030 && !seen.has('cabin')) {
        seen.add('cabin')
        await press('KeyC', s)
      }
      samples.push(s)
      if (count++ % 56 === 0)
        console.log(
          s.t.toFixed(1),
          Math.round(s.s),
          s.d.toFixed(2),
          Math.round(s.v * 3.6),
          s.rank,
          Math.round(s.fps),
          s.view,
          s.invalid,
        )
      for (const [name, m] of Object.entries({
        start: 55,
        bridge: 425,
        bend: 695,
        tunnel: 1185,
        exit: EXIT + 8,
        brake: HAIRPIN - 72,
        hairpin: HAIRPIN + 47,
        away: HAIRPIN + 146,
      })) {
        if (!seen.has(name) && s.s > m) {
          seen.add(name)
          await record(name, s)
        }
      }
    }
    await page.waitForTimeout(13)
  }
  for (const code of down) await send(code, false, samples.at(-1))
  return { log, samples }
}
async function main() {
  const out = process.env.LIVEN_OUT || 'output/v2/keyboard'
  await mkdir(out, { recursive: true })
  const browser = await chromium.launch({ channel: process.env.LIVEN_BROWSER || 'chrome' })
  const errors = []
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 500))
    })
    const url = new URL(process.env.LIVEN_URL || pathToFileURL('dist/index.html').href)
    url.search = '?check=manual'
    await page.goto(url.href)
    await page.waitForSelector('#telemetry', { state: 'attached' })
    await page.locator('#ignite').click()
    const photos = []
    const result = await play(page, {
      camera: true,
      inside: process.argv.includes('--inside'),
      record: (name) => {
        photos.push(page.screenshot({ path: out + '/' + name + '.png' }))
      },
    })
    await Promise.all(photos)
    const { log, samples } = result
    const section = (lo, hi) => {
      const run = samples.filter((s) => s.s > lo && s.s < hi)
      return {
        from: run[0]?.t,
        to: run.at(-1)?.t,
        maxD: Math.max(...run.map((s) => Math.abs(s.d))),
        wall: Math.max(...run.map((s) => s.wall)),
        vMin: Math.min(...run.map((s) => s.v * 3.6)),
        vMax: Math.max(...run.map((s) => s.v * 3.6)),
        keys: log.filter((e) => e.s >= lo && e.s <= hi).length,
      }
    }
    const summary = {
      url: url.search,
      version: browser.version(),
      end: samples.at(-1)?.s,
      keys: log.length,
      bridge: section(BRIDGE.start, BRIDGE.end),
      hairpin: section(EXIT, HAIRPIN + 145),
      errors,
    }
    await writeFile(out + '/keys.json', JSON.stringify({ summary, log, samples }, null, 2))
    console.log(summary)
    assert.deepEqual(errors, [])
    assert.ok(summary.end >= 1700 && summary.bridge.keys > 0 && summary.hairpin.keys > 0)
    assert.ok(!samples.at(-1).invalid && summary.bridge.wall < 0.18 && summary.hairpin.wall < 0.18)
  } finally {
    await browser.close()
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()

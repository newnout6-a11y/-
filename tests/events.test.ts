import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier2d-compat'
import { DT, neutral } from '../src/physics/vehicle'
import { standardEntry } from '../src/simulation/entry'
import { events, route, isMode } from '../src/simulation/events'
import { Race } from '../src/simulation/race'
import { Driver } from '../src/simulation/driver'
import { Progress } from '../src/simulation/progress'
import { HALF } from '../src/simulation/track'

await R.init()
test('dock gates credit only the forward crossing with valid projection, including fractional finish time', () => {
  const p = new Progress('sprint')
  const r = route('sprint')
  assert.equal(isMode('sprint'), true)
  assert.equal(isMode('__proto__'), false)
  assert.equal(r.length, 780)
  assert.equal(r.gates, 15)
  const g = p.rankDistance
  for (const [x, y, d] of [
    [g - 0.1, g + 0.1, HALF + 0.01],
    [g - 0.4, g + 1, 0],
    [g + 0.1, g - 0.1, 0],
    [g - 0.1, NaN, 1],
    [g + 51.9, g + 52.1, 0],
  ]) {
    assert.equal(p.advance(x, y, d, 1, DT), false)
    assert.equal(p.next, 1)
  }
  for (let i = 1; i <= r.gates; i++) {
    const gate: number = r.start + (i * r.length) / r.gates
    assert.equal(p.advance(gate - 0.1, gate + 0.1, 0, i * 2, DT), i === r.gates)
  }
  assert.ok(Math.abs(p.finish! - (30 - DT / 2)) < 1e-8)
  assert.equal(p.sectors[0].length, 3)
  assert.equal(
    p.sectors[0].reduce((s, t) => s + t, 0),
    p.finish,
  )
  assert.equal(p.advance(p.rankDistance - 0.1, p.rankDistance + 0.1, 0, 31, DT), false)
})
test('unlimited practice tracks invalid laps without counting them as personal bests', () => {
  const p = new Progress('practice')
  p.resetCar()
  for (let n = 0; n < 5; n++) {
    for (let j = 0; j < p.route.gates; j++) {
      const g = p.rankDistance
      p.advance(g - 0.1, g + 0.1, 0, p.next * 2, DT)
    }
    if (!n) assert.equal(p.bestLap, null)
  }
  assert.deepEqual(p.clean, [false, true, true, true, true])
  assert.equal(p.finish, null)
  assert.equal(p.laps.length, 5)
  assert.ok(Math.abs(p.bestLap! - 80) < 0.0001)
})
for (const id of ['volna', 'briz'] as const)
  test(id + ' finishes the dock route through all 15 gates', () => {
    const r = new Race()
    try {
      r.mounted = standardEntry(id)
      r.reset('sprint', 'racing')
      const control = new Driver(r.me)
      assert.equal(r.me.s, route('sprint').start - 11)
      assert.equal(r.entries.length, events.sprint.drivers)
      let n = 0
      r.onLap = () => n++
      for (let i = 0; i < 120 * 75 && r.active; i++) r.step(control.control(r.me, r.cars))
      assert.equal(r.phase, 'finish')
      assert.equal(r.progress.next, 16)
      assert.equal(r.progress.sectors[0].length, 3)
      assert.equal(n, 1)
      assert.ok(r.time > 17 && r.time < 71)
      assert.ok(r.me.s >= r.course.start + r.course.length)
      for (let i = 0; i < 100; i++) r.step(neutral())
      assert.equal(n, 1)
    } finally {
      r.world.free()
    }
  })
test('a nonzero local seat has independent steering, recovery, entry and eligibility', () => {
  const r = new Race()
  try {
    const grid = [standardEntry(), standardEntry('briz')]
    r.reset('sprint', 'racing', grid, 1)
    assert.equal(r.rivals.length, 0)
    assert.equal(r.me.spec.name, 'Mica R')
    assert.equal(r.me, r.cars[1])
    for (let i = 0; i < 120; i++) r.stepMany([neutral(), { ...neutral(), gas: 1 }])
    assert.ok(r.me.speed > 1)
    assert.ok(r.cars[0].speed < 0.1)
    assert.equal(r.returnToRoad(), true)
    assert.equal(r.returnToRoad(), false)
    assert.equal(r.standings[0].invalid, false)
    assert.equal(r.standings[1].invalid, true)
    assert.equal(r.cooldowns[0], 0)
    assert.equal(r.returnToRoad(0), true)
    assert.throws(() => r.reset('race', 'racing', grid, 3))
  } finally {
    r.world.free()
  }
})

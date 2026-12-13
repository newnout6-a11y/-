import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier2d-compat'
import { angle, short } from '../src/math'
import { Car, DT, makeWorld, neutral } from '../src/physics/vehicle'
import { Input } from '../src/ui/input'
import { Driver } from '../src/simulation/driver'
import { replay } from '../src/simulation/ghost'
import { Progress } from '../src/simulation/progress'
import { Race, Stepper } from '../src/simulation/race'
import { GATES, HALF, LENGTH, ENTRY, EXIT, HAIRPIN, locate, road, water } from '../src/simulation/track'

await R.init()

test('continuous circuit, projection on both sides and across the line', () => {
  for (let s = -50; s < LENGTH + 100; s += 2.31) {
    const p = road(s),
      q = road(s + 0.5)
    assert.ok(Math.abs(Math.hypot(p.x - q.x, p.y - q.y) - 0.5) < 0.002)
    assert.ok(Math.abs(angle(q.h - p.h)) < 0.013)
    for (const d of [-7, 0, 7]) {
      const a = locate(road(s, d), s - 0.75)
      assert.ok(Math.abs(a.d - d) < 0.002 && Math.abs(a.s - s) < 0.002)
    }
  }
  assert.ok(water(ENTRY + 40, 1) < 0.03)
  assert.ok(water(EXIT + 5, 1) > 0.18)
  assert.ok(water(HAIRPIN, 5) > 0.95 && water(HAIRPIN, -5) < 0.5)
})

test('no credit for cutting across gates, going off circuit or reversing over the line', () => {
  const p = new Progress()
  const step = LENGTH / GATES
  const cross = (gate: number, d = 0) => p.advance(gate * step - 0.1, gate * step + 0.1, d, gate * 2, DT)
  cross(0)
  cross(GATES)
  p.advance(0.5, LENGTH * 0.7, 0, 1, DT)
  cross(1, HALF + 0.01)
  cross(2)
  assert.equal(p.next, 1)
  for (let i = 1; i <= GATES; i++) cross(i)
  assert.equal(p.laps.length, 1)
  p.advance(LENGTH + 0.1, LENGTH - 0.1, 0, 81, DT)
  cross(GATES)
  assert.equal(p.laps.length, 1)
  assert.equal(p.next, GATES + 1)
})

function exercise(h: number, wet: number, brake: boolean, hand = false) {
  const w = makeWorld()
  try {
    const c = new Car(w, 0, 20, 0)
    c.place(20, 0, h)
    const speed = brake ? 100 / 3.6 : 34
    c.body.setLinvel({ x: Math.sin(h) * speed, y: Math.cos(h) * speed }, true)
    c.sync()
    let hit = 0,
      slip = 0,
      maxD = 0,
      maxYaw = 0
    for (let i = 0; i < 4 / DT; i++) {
      c.drive(
        {
          gas: brake || hand ? 0 : 1,
          brake: brake ? 1 : 0,
          steer: hand && i < 120 ? 1 : 0,
          hand: hand && i < 140,
        },
        wet,
      )
      w.step()
      c.sync()
      maxD = Math.max(maxD, Math.abs(c.on.d))
      hit = Math.max(hit, c.hit)
      slip = Math.max(slip, c.slip)
      maxYaw = Math.max(maxYaw, Math.abs(c.h))
      if (brake && c.forward < 0.05) break
    }
    return { distance: c.s - 20, hit, maxD, slip, maxYaw, speed: c.speed }
  } finally {
    w.free()
  }
}
test('100 km/h braking on a level straight, tyre water fraction is the only variable', (t) => {
  const dry = exercise(0, 0.015, true),
    rain = exercise(0, 0.35, true),
    pool = exercise(0, 1, true)
  t.diagnostic(
    'Stopping distances in metres ' + [dry, rain, pool].map((r) => r.distance.toFixed(2)).join(' / '),
  )
  assert.ok(dry.distance < rain.distance && pool.distance > dry.distance * 1.5)
  assert.ok(pool.maxD < 0.02 && pool.speed < 0.05)
})
test('rail contacts dissipate energy, contain the body and stop a pinned nose', () => {
  for (const h of [0.32, -0.65, 1.3, Math.PI / 2]) {
    const r = exercise(h, 0.33, false)
    assert.ok(
      r.hit > 0.04 &&
        r.maxD < HALF - 0.8 &&
        (Math.abs(h) < 0.8 ? r.distance > 28 && r.speed > 6 : r.speed < 12),
      JSON.stringify(r),
    )
  }
})
test('handbrake unbalances the rear axle and permits rotation', () => {
  const r = exercise(0, 0.32, false, true)
  assert.ok(r.slip > 0.65 && r.maxYaw > 1)
})

test('a car-to-car impact transfers momentum without tunnelling through the other body', () => {
  const w = makeWorld()
  try {
    const back = new Car(w, 0, 20, 0),
      front = new Car(w, 1, 32, 0)
    back.body.setLinvel({ x: 0, y: 32 }, true)
    back.sync()
    let impact = 0,
      minimumGap = Infinity
    for (let i = 0; i < 120; i++) {
      back.drive(neutral())
      front.drive(neutral())
      w.step()
      back.sync()
      front.sync()
      impact = Math.max(impact, back.hit)
      minimumGap = Math.min(minimumGap, front.s - back.s)
    }
    assert.ok(impact > 0.5 && minimumGap > 4 && minimumGap < 4.6)
    assert.ok(front.forward > 12 && back.forward < 17 && front.s > 42)
  } finally {
    w.free()
  }
})

test('restarting clears fractional simulation time', () => {
  const ticks = new Stepper()
  let steps = 0
  const tick = () => {
    steps++
  }
  ticks.frame(0.8 * DT, tick)
  ticks.reset()
  ticks.frame(0.5 * DT, tick)
  assert.equal(steps, 0)
  ticks.frame(0.5 * DT, tick)
  assert.equal(steps, 1)
})
test('pause freezes physics and timing, recovery never grants progress, restart clears a run', () => {
  const r = new Race()
  try {
    r.reset('trial', 'racing')
    const up = { ...neutral(), gas: 1 }
    for (let i = 0; i < 600; i++) r.step(up)
    const start = r.me.s,
      time = r.time
    r.pause(true)
    r.returnToRoad()
    for (let i = 0; i < 100; i++) r.step(up)
    assert.equal(r.me.s, start)
    assert.equal(r.time, time)
    r.pause(false)
    r.returnToRoad()
    assert.ok(r.me.s <= start - 3 && r.me.speed === 0 && Math.abs(r.me.on.d) < 0.01)
    r.reset('race', 'racing')
    assert.equal(r.time, 0)
    assert.equal(r.cars.length, 4)
    assert.equal(r.order()[3], r.me)
    assert.equal(r.progress.next, 1)
  } finally {
    r.world.free()
  }
})
test('reverse gear actually drives backward without awarding a gate', () => {
  const r = new Race()
  try {
    r.reset('trial', 'racing')
    for (let i = 0; i < 500; i++) r.step({ ...neutral(), brake: 1 })
    assert.equal(r.me.gear, -1)
    assert.ok(r.me.s < -31 && r.progress.wrongFor > 1 && r.progress.next === 1)
  } finally {
    r.world.free()
  }
})

test('an AI driver reverses out of a bad angle at the rail and recovers without a jump', () => {
  const w = makeWorld()
  try {
    const car = new Car(w, 1, 20, 5.6),
      pilot = new Driver(car, 0.94)
    car.place(20, 5.6, 2.4)
    let reversed = false
    for (let i = 0; i < 16 / DT; i++) {
      const before = car.pose()
      car.drive(pilot.control(car, [car]))
      w.step()
      car.sync()
      reversed ||= car.gear === -1
      assert.ok(Math.hypot(car.x - before.x, car.y - before.y) < 0.6)
    }
    assert.ok(reversed && car.s > 90 && Math.abs(angle(car.h - car.on.h)) < 0.35)
  } finally {
    w.free()
  }
})

test('an 8 Hz keyboard driver finishes while riding the barriers loses pace and invalidates records', (t) => {
  function drive(steering: boolean) {
    const race = new Race()
    try {
      race.reset('race', 'racing')
      const pilot = new Driver(race.me)
      let cmd = { ...neutral(), gas: 1 }
      const input = new Input()
      let near = 0,
        wall = 0,
        wallMetres = 0,
        energy = 0
      while (race.active && race.time < 315) {
        if (steering) {
          const proposal = pilot.control(race.me, race.cars)
          // Eight decisions per second with key states only. No analogue axes.
          if (race.ticks % 15 === 0)
            cmd = {
              gas: Number(proposal.gas > 0.27),
              brake: Number(proposal.brake > 0.37),
              steer: Math.abs(proposal.steer) > 0.38 ? Math.sign(proposal.steer) : 0,
              hand: false,
            }
        }
        const ms = race.time * 1000
        input.key('KeyW', !!cmd.gas, ms)
        input.key('KeyS', !!cmd.brake, ms)
        input.key('KeyA', cmd.steer < 0, ms)
        input.key('KeyD', cmd.steer > 0, ms)
        const c = race.me,
          before = c.speed
        race.step(input.sample(ms + DT * 500))
        if (c.clearance < 0.15) near += DT
        if (c.wallTouch) {
          wall += DT
          wallMetres += c.speed * DT
          energy += 0.5 * c.spec.mass * Math.max(0, before ** 2 - c.speed ** 2)
        }
      }
      return {
        rank: race.order().indexOf(race.me) + 1,
        time: race.time,
        finished: race.phase === 'finish',
        distance: race.me.s + 11,
        wall,
        near,
        wallMetres,
        energy,
        valid: race.progress.valid,
        record: race.best?.time ?? null,
      }
    } finally {
      race.world.free()
    }
  }
  const keys = drive(true),
    held = drive(false)
  t.diagnostic(JSON.stringify({ keys, held }))
  assert.ok(keys.finished && keys.time < 290 && keys.rank === 1 && keys.wall < 1 && keys.valid.every(Boolean))
  assert.ok(!held.finished && held.rank === 4 && held.distance < 3 * LENGTH * 0.89)
  assert.ok(
    held.wall > 12 && held.wallMetres > 100 && held.energy > 1e6 && !held.valid.some(Boolean) && !held.record,
  )
})

function run(hz: number, pace: number) {
  const r = new Race(),
    stepper = new Stepper()
  try {
    r.reset('race')
    const driver = new Driver(r.me, pace)
    let overtakes = 0,
      prevRank = 3,
      exit = false
    for (let f = 0; f < 320 * hz && r.active; f++) {
      stepper.frame(1 / hz, () => {
        if (r.active) r.step(r.phase === 'racing' ? driver.control(r.me, r.cars) : neutral())
      })
      const rank = r.order().indexOf(r.me)
      if (rank < prevRank) overtakes++
      prevRank = rank
      if (r.me.s >= EXIT - 15 && r.me.s < EXIT + 75) {
        exit ||= r.cars
          .slice(1)
          .some((c) => c.braking && short(r.me.s, c.s, LENGTH) > 0 && short(r.me.s, c.s, LENGTH) < 40)
      }
    }
    assert.equal(r.phase, 'finish')
    assert.equal(r.progress.laps.length, 3)
    assert.ok(r.standings.every((p) => p.laps.length >= 2))
    assert.ok(r.best && r.best.time === Math.min(...r.progress.laps))
    assert.ok(Math.abs(r.best.frames.at(-1)![4] - LENGTH) < 0.001)
    if (r.best.time !== r.progress.laps[0]) assert.equal(r.best.frames[0][4], 0)
    const ghost = replay(r.best, r.best.time / 2)
    assert.ok(ghost && ghost.s > 900 && ghost.s < 1900)
    assert.equal(replay(r.best, r.best.time + 1), null)
    return { laps: r.progress.laps, time: r.time, rank: prevRank + 1, overtakes, exit }
  } finally {
    r.world.free()
  }
}
test('three full laps at 30 and 60 Hz yield identical times, a pass and a win', (t) => {
  const a = run(30, 1),
    b = run(60, 1)
  t.diagnostic(JSON.stringify(a))
  assert.deepEqual(a.laps, b.laps)
  assert.equal(a.time, b.time)
  assert.equal(a.rank, 1)
  assert.ok(a.overtakes > 0 && a.exit)
  assert.ok(a.laps.every((x) => x >= 60 && x <= 90))
})
test('a slower player can lose, with no scripted finish', (t) => {
  const b = run(60, 0.87)
  t.diagnostic(JSON.stringify(b))
  assert.ok(b.rank > 1)
})

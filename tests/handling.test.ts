import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier2d-compat'
import { Car, DT, makeWorld, neutral, type Controls } from '../src/physics/vehicle'
import { stock } from '../src/physics/cars'
import { Stepper, Race } from '../src/simulation/race'
import { Progress } from '../src/simulation/progress'
import { HAIRPIN, HALF, GATES, LENGTH } from '../src/simulation/track'
import { Input, padControls } from '../src/ui/input'
import { mkdirSync, writeFileSync } from 'node:fs'
await R.init()

function straight(
  speed: number,
  test: (c: Car, tick: (input: Controls, wet?: number) => void) => void,
  heading = 0,
) {
  const w = makeWorld()
  try {
    const c = new Car(w, 0, 20, 0)
    c.place(20, 0, heading)
    c.body.setLinvel({ x: (Math.sin(heading) * speed) / 3.6, y: (Math.cos(heading) * speed) / 3.6 }, true)
    c.sync()
    test(c, (input, wet = 0.35) => {
      c.drive(input, wet)
      w.step()
      c.sync()
    })
  } finally {
    w.free()
  }
}
function pulse(ms: number, phase: number, hz: number, speed: number, key: string, sport = false) {
  const input = new Input(),
    clock = new Stepper()
  let ticks = 0,
    release = 0,
    wheel = 0,
    yaw = 0,
    d = 0
  straight(speed, (c, tick) => {
    c.setup.profile = sport ? 'sport' : 'standard'
    let down = false,
      up = false
    for (let i = 1; i <= hz; i++) {
      const now = (i * 1000) / hz
      if (!down && phase <= now) {
        input.key(key, true, phase)
        down = true
      }
      if (!up && phase + ms <= now) {
        input.key(key, false, phase + ms)
        up = true
      }
      clock.frame(
        1 / hz,
        (at) => {
          const cmd = input.sample(at)
          tick(cmd)
          if (cmd.steer) {
            ticks++
            release = (c.h * 180) / Math.PI
            wheel = (c.steerAngle * 180) / Math.PI
          }
        },
        now,
      )
    }
    yaw = (c.h * 180) / Math.PI
    d = c.on.d
  })
  return { ms, phase, hz, speed, key, sport, ticks, release, wheel, yaw, d }
}

test('DOM timestamps give reproducible 50/100/250 ms steering in both directions across frame rates', (t) => {
  const rows: ReturnType<typeof pulse>[] = []
  let worst = 0
  for (const speed of [60, 100, 160])
    for (const key of ['KeyA', 'KeyD'])
      for (const ms of [50, 100, 250]) {
        const samples: number[] = []
        for (const hz of [30, 60, 120, 144])
          for (const phase of [0, 4, 8.2, 13, 20, 28, 32.9]) {
            const r = pulse(ms, phase, hz, speed, key)
            assert.equal(r.ticks, ms * 0.12)
            assert.ok(Math.sign(r.d) === (key === 'KeyD' ? 1 : -1))
            rows.push(r)
            samples.push(Math.abs(r.d))
          }
        const range = Math.max(...samples) - Math.min(...samples)
        if (ms === 50) worst = Math.max(range, worst)
        assert.ok(range < (ms === 50 ? 0.1 : 0.24), JSON.stringify({ ms, speed, key, range }))
      }
  const taps = [50, 100, 250, 700].flatMap((ms) => [
    pulse(ms, 0, 120, 100, 'KeyD'),
    pulse(ms, 0, 120, 100, 'KeyD', true),
  ])
  assert.ok(taps[0].d > 0.16 && taps[0].d < 0.34 && taps[1].d > taps[0].d)
  assert.ok(taps[2].release > 0.39 && taps[2].yaw < 2.1 && taps[2].d > 0.46)
  assert.ok(taps[4].release > 3.1 && taps[6].release > 16 && taps[6].d > 3.85)
  t.diagnostic(JSON.stringify({ count: rows.length, worst, taps }))
  if (process.env.LIVEN_REPORT) {
    mkdirSync('output/v2', { recursive: true })
    writeFileSync('output/v2/steering.json', JSON.stringify({ rows, worst, taps }, null, 2))
  }
})
test('mid-frame delivery, focus reset, skipped seconds, triggers and independent pointers', () => {
  const i = new Input(),
    clock = new Stepper()
  i.key('KeyD', true, 7)
  i.key('KeyD', false, 24)
  const axes: number[] = []
  clock.frame(1 / 30, (t) => axes.push(i.sample(t).steer), 1000 / 30)
  assert.deepEqual(axes, [0, 1, 1, 0])
  i.key('KeyA', true, 40)
  i.key('KeyA', false, 90)
  clock.frame(2, (t) => assert.equal(i.sample(t).steer, 0), 2033)
  i.pointer(2, 'wheel', -0.271, 2200)
  i.pointer(5, 'KeyW', 0.437, 2200)
  i.pointer(1, 'KeyS', 0.12, 2210)
  assert.deepEqual(i.sample(2211), { hand: false, steer: -0.271, gas: 0.437, brake: 0.12 })
  i.pointer(2, 'wheel', 1, 2212)
  i.pointer(1, null, 0, 2213)
  assert.deepEqual(i.sample(2214), { hand: false, steer: 1, gas: 0.437, brake: 0 })
  i.key('KeyB', true, 2217)
  assert.ok(i.lookingBack)
  i.clear()
  clock.reset()
  assert.deepEqual(i.sample(4000), neutral())
  assert.ok(!i.lookingBack)
  const buttons = Array.from({ length: 8 }, (_, n) => ({
    pressed: n === 0,
    value: n === 7 ? 0.63 : n === 6 ? 0.235 : 0,
    touched: false,
  }))
  assert.deepEqual(padControls({ axes: [-1], buttons }), { steer: -1, gas: 0.63, brake: 0.235, hand: true })
  assert.equal(padControls({ axes: [0.04], buttons }).steer, 0)
  assert.ok(Math.abs(padControls({ axes: [0.5375], buttons }).steer - 0.5) < 1e-6)
})
test('double lane change, immediate countersteer, natural centering and adjustable sensitivity', (t) => {
  straight(100, (c, tick) => {
    let cross = 0
    for (let i = 0; i < 225; i++) {
      tick({ ...neutral(), steer: i < 31 ? -1 : i >= 66 && i < 97 ? 1 : 0 })
    }
    t.diagnostic(JSON.stringify({ d: c.on.d, h: c.h, v: c.speed }))
    assert.ok(c.on.d < -0.95 && c.on.d > -3.7 && Math.abs(c.h) < 0.055)
    for (let i = 0; i < 33; i++) tick({ ...neutral(), steer: -1 })
    while (c.steer < 0 && cross < 15) {
      tick({ ...neutral(), steer: 1 })
      cross++
    }
    assert.ok(cross <= 4)
  })
  const angles: number[] = []
  for (const sensitivity of [0.6, 1, 1.5])
    straight(60, (c, tick) => {
      c.setup.sensitivity = sensitivity
      for (let i = 0; i < 20; i++) tick({ ...neutral(), steer: 1 })
      angles.push(c.steerAngle)
    })
  assert.ok(angles[0] < angles[1] && angles[1] < angles[2])
})
test('brake overrides throttle, full stop requires a fresh press for reverse', () => {
  for (const gas of [0, 1])
    straight(100, (c, tick) => {
      for (let i = 0; i < 570; i++) tick({ ...neutral(), brake: 1, gas })
      assert.ok(c.speed < 0.02 && c.gear === 1 && c.s < 52 && c.s > 45)
      for (let i = 0; i < 12; i++) tick(neutral())
      for (let i = 0; i < 130; i++) tick({ ...neutral(), brake: 1 })
      assert.ok(c.forward < -2 && Number(c.gear) === -1)
    })
})
test('load transfer, front scrub while braking, rear rotation under handbrake and asymmetric water', (t) => {
  const cases: { h: number; v: number; scrub: number; slip: number; load: number }[] = []
  for (const [brake, hand] of [
    [0, false],
    [1, false],
    [0, true],
  ] as const)
    straight(115, (c, tick) => {
      let scrub = 0,
        slip = 0
      for (let i = 0; i < 93; i++) {
        tick({ gas: 0, steer: 1, brake, hand })
        scrub = Math.max(scrub, c.scrub)
        slip = Math.max(slip, c.slip)
      }
      cases.push({ h: c.h, v: c.forward, scrub, slip, load: c.transfer })
    })
  t.diagnostic(JSON.stringify(cases))
  assert.ok(
    cases[1].v < cases[0].v - 6 && cases[1].h > 0.045 && cases[1].h < cases[0].h && cases[1].load < -0.08,
  )
  assert.ok(cases[2].slip > cases[0].slip + 0.35 && cases[2].h > cases[0].h)
  const w = makeWorld()
  try {
    const c = new Car(w, 0, HAIRPIN - 28, 1.1)
    c.body.setLinvel({ x: 0, y: -25 }, true)
    c.sync()
    c.drive({ ...neutral(), brake: 1 })
    assert.ok(c.wetRight > c.wetLeft + 0.12 && Math.abs(c.body.angvel()) > 0.0001)
  } finally {
    w.free()
  }
})
test('glancing rail contact versus head-on energy loss and deliberate reverse out of a pin', (t) => {
  const cases: { speed: number; hit: number; contact: number }[] = []
  for (const h of [0.16, 0.65, Math.PI / 2])
    straight(
      122.4,
      (c, tick) => {
        let first = -1,
          lowest = 100,
          hit = 0,
          contact = 0
        for (let i = 0; i < 7 / DT; i++) {
          const elapsed = (i - first) * DT,
            hard = h > 1
          const early = first < 0
          const gas = Number(!hard || early || elapsed > 1.99)
          const brake = Number(hard && !early && elapsed > 0.4 && elapsed < 1.96)
          const steer = early
            ? 0
            : hard
              ? elapsed < 0.75
                ? 0
                : elapsed < 1.96
                  ? 1
                  : elapsed < 3.65 && c.h > 0.02
                    ? -1
                    : 0
              : elapsed < 0.39
                ? -1
                : elapsed < 0.95 && c.h < -0.035
                  ? 1
                  : 0
          const prev = c.pose()
          tick({ gas, brake, steer, hand: false })
          assert.ok(Math.abs(c.on.d) < HALF - 0.84 && Math.hypot(c.x - prev.x, c.y - prev.y) < 0.46)
          if (c.wallTouch) {
            if (first < 0) first = i
            contact += DT
          }
          if (first >= 0 && elapsed < 0.35) lowest = Math.min(lowest, c.speed)
          hit = Math.max(hit, c.hit)
        }
        cases.push({ speed: lowest, hit, contact })
        assert.ok(
          first > 0 && c.s > 40 && c.forward > 12 && c.clearance > 0.1,
          JSON.stringify({ first, s: c.s, v: c.forward, clearance: c.clearance }),
        )
      },
      h,
    )
  t.diagnostic(JSON.stringify(cases))
  assert.ok(cases[0].speed > 22 && cases[1].speed < 21 && cases[2].speed < 4 && cases[2].hit > 0.85)
})
test('wall and reset disqualify only the affected timed lap, leave the next lap recordable', () => {
  const r = new Race()
  try {
    r.reset('trial', 'racing')
    const p = r.progress
    p.contact(0.05, 1.1, 0)
    assert.ok(!p.invalid)
    p.contact(0.59, 11, 0)
    assert.ok(p.invalid)
    const cross = (lap: number) => {
      p.next = lap * GATES
      const c = r.me
      c.place(lap * LENGTH - 0.03, 0)
      c.body.setLinvel({ x: 0, y: 15 }, true)
      c.sync()
      r.ticks = lap * 9600
      r.step(neutral())
    }
    cross(1)
    assert.equal(r.best, null)
    assert.ok(!p.invalid)
    cross(2)
    assert.ok(r.best)
    r.returnToRoad()
    cross(3)
    assert.deepEqual(p.valid, [false, true, false])
    const q = new Progress()
    q.contact(0.7, 0.1, 0)
    assert.ok(q.invalid)
  } finally {
    r.world.free()
  }
})
test('at parking speed steering reaches a tight lock with either chassis', () => {
  for (const id of ['volna', 'briz'] as const) {
    const w = makeWorld()
    try {
      const c = new Car(w, 0, 20, 0, stock(id))
      c.body.setLinvel({ x: 0, y: 2.8 }, true)
      c.sync()
      for (let i = 0; i < 60; i++) {
        c.drive({ ...neutral(), steer: 1 }, 0.35)
        w.step()
        c.sync()
      }
      assert.ok(c.steerAngle > 0.49 && c.spec.wheelbase / Math.tan(c.steerAngle) < 5)
    } finally {
      w.free()
    }
  }
})

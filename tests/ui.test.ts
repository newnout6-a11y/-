import test from 'node:test'
import assert from 'node:assert/strict'
import { Input } from '../src/ui/input'
import { Saves, clock, defaults } from '../src/ui/storage'
import { Budget } from '../src/render/quality'
import { Rig } from '../src/render/camera'
import { Optics } from '../src/render/optics'
import { commonUniforms } from '../src/render/atmosphere'
import type { Race } from '../src/simulation/race'
import { Pane, blade, swept, type Drop } from '../src/render/pane'
import { ghostTimeAt, replay, type Ghost } from '../src/simulation/ghost'

test('physical keys, paired touch pointers and focus clearing', () => {
  const input = new Input()
  input.keys.add('KeyA')
  input.keys.add('KeyW')
  assert.deepEqual(input.controls, { steer: -1, gas: 1, brake: 0, hand: false })
  input.clear()
  input.fingers.set(10, 'ArrowRight')
  input.fingers.set(20, 'KeyS')
  assert.deepEqual(input.controls, { steer: 1, gas: 0, brake: 1, hand: false })
  input.fingers.delete(20)
  assert.equal(input.controls.steer, 1)
  input.keys.add('Space')
  assert.equal(input.controls.hand, true)
  input.clear()
  assert.deepEqual(input.controls, { steer: 0, gas: 0, brake: 0, hand: false })
})

const personal: Ghost = {
  time: 80,
  frames: [
    [0, 0, 0, 3.12, 0],
    [1, 2, 10, -3.12, 10],
    [80, 0, 0, 0, 2729],
  ],
}
test('ghost gap uses precise first crossing times including a spin and a second attempt', () => {
  const lap: Ghost = {
    time: 7,
    frames: [
      [0, 0, 0, 0, 0],
      [1, 0, 10, 0, 10],
      [2, 0, 10, 0, 10],
      [5, 0, 5, 0, 5],
      [6, 0, 9, 0, 9],
      [7, 0, 19, 0, 19],
    ],
  }
  assert.equal(ghostTimeAt(lap, -1), null)
  assert.equal(ghostTimeAt(lap, 0), 0)
  assert.equal(ghostTimeAt(lap, 2.5), 0.25)
  assert.ok(Math.abs(ghostTimeAt(lap, 9.8)! - 0.98) < 1e-8)
  assert.equal(ghostTimeAt(lap, 10), 1)
  assert.equal(ghostTimeAt(lap, 11), 6.2)
  assert.equal(ghostTimeAt(lap, 19), 7)
  assert.equal(ghostTimeAt(lap, 19.1), null)
  assert.equal(replay(lap, 1.15)?.spin, replay(lap, 1.84)?.spin)
})
test('time formatting handles millisecond carry, ghost takes shortest angular path', () => {
  assert.equal(clock(59.9999), '1:00,000')
  assert.equal(clock(0), '0:00,000')
  assert.equal(clock(433.2912), '7:13,291')
  const p = replay(personal, 0.5)!
  assert.equal(p.x, 1)
  assert.ok(Math.abs(p.h - Math.PI) < 1e-6)
  assert.equal(replay(personal, 85), null)
})
test('invalid saves, settings limits, quota failure and test isolation', () => {
  const map = new Map<string, string>()
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v)
    },
  }
  const normal = new Saves(store),
    tests = new Saves(store, true)
  normal.saveGhost(personal)
  assert.deepEqual(normal.readGhost(), personal)
  assert.equal(tests.readGhost(), null)
  const current = defaults(true)
  normal.save(current)
  assert.deepEqual(normal.read(), current)
  map.delete('liven.2.options.2.0.port.race.volna')
  map.set('liven.2.options', '{"volume":-7,"density":35,"quality":"bad","mute":"false"}')
  assert.deepEqual(normal.read(), { ...defaults(), volume: 0 })
  map.set('liven.2.lap.2.0.port.race.volna', '{"time":31,"frames":[[0,0,1,2,3],[4,5]]}')
  assert.equal(normal.readGhost(), null)
  map.set('liven.2.options', '!')
  assert.deepEqual(normal.read(), defaults())
  const full = new Saves({
    getItem: () => null,
    setItem: () => {
      throw Error('quota')
    },
  })
  full.saveGhost(personal)
  assert.ok(full.failed)
})

test('quality lowers effects before resolution and only recovers after sustained headroom', () => {
  const budget = new Budget()
  function run(fps: number, seconds: number) {
    for (let i = 0; i < fps * seconds; i++) budget.observe(1 / fps, true)
  }
  run(30, 2.2)
  assert.equal(budget.quality, 1)
  assert.equal(budget.scale, 1)
  run(30, 2.2)
  assert.equal(budget.quality, 0)
  assert.equal(budget.scale, 1)
  run(30, 2.2)
  assert.ok(budget.scale < 1)
  run(60, 2)
  assert.equal(budget.quality, 0)
  run(60, 40)
  assert.equal(budget.quality, 2)
  budget.choose('high')
  run(20, 8)
  assert.equal(budget.quality, 2)
  assert.equal(budget.scale, 1)
})
const drop = (x: number, y: number, r = 3): Drop => ({ x, y, r, vx: 0, vy: 0, age: 1, ttl: 8 })
test('drops merge across bin boundaries and slider only clears its own path', () => {
  const pane = new Pane()
  pane.drops.push(drop(17, 100, 3), drop(19, 100, 4), drop(80, 350))
  pane.merge()
  const live = pane.drops.filter((d) => d.r > 0)
  assert.equal(live.length, 2)
  assert.equal(live[0].r, 5)
  pane.wipeSlider(2, 97, 38, 12)
  assert.equal(live[0].r, 0)
  assert.equal(live[1].r, 3)
})
test('wiper sweeps the whole arc and avoids the blind corner', () => {
  const from = blade(1280, 0.07),
    to = blade(1280, 0.39)
  assert.equal(swept(705, 328, from.a, to), true)
  assert.equal(swept(15, 12, from.a, to), false)
  const pane = new Pane()
  pane.reset('glass', 16 / 9, false)
  pane.drops.push(drop(705, 328), drop(15, 12))
  for (let i = 0; i < 18; i++) pane.update(1 / 30, 1, 31, 0, 0)
  assert.ok(!pane.drops.some((d) => d.x === 705 && d.y === 328))
  pane.density = 0
  pane.update(1 / 30, 1, 31, 0, 0)
  assert.equal(pane.drops.length, 0)
  assert.equal(pane.wiper.a, blade(1280, 0).a)
})
test('tunnel prevents new drops and old water recedes over time', () => {
  const pane = new Pane()
  pane.reset('glass', 16 / 9, false)
  pane.update(0.25, 0, 46, 0.2, 0)
  assert.equal(pane.drops.length, 0)
  for (let i = 0; i < 135; i++) pane.update(1 / 60, 1, 32, 0.1, 0.6)
  const start = pane.drops.length
  assert.ok(start > 100)
  pane.update(1 / 60, 0, 50, 0.01, 0)
  assert.ok(pane.drops.length > 0)
  for (let i = 0; i < 200; i++) pane.update(1 / 60, 0, 50, 0.01, 0)
  assert.equal(pane.drops.length, 0)
})

test('an immediate restart faces the grid and clears the outgoing tunnel lighting and sweep', () => {
  const rig = new Rig(),
    race = { phase: 'racing', me: { forward: 39, hit: 1 }, cooldown: 0 } as Race
  const pos = { x: 550, y: 300, s: 1282.6, spin: 0, h: Math.PI, roll: 0, pitch: 0 }
  rig.update(race, pos, 0.016, 11, 16 / 9)
  rig.reset()
  const next = { ...pos, x: 2.2, y: -11, s: -11, h: 0 }
  race.me.forward = 0
  race.me.hit = 0
  rig.update(race, next, 0.016, 15, 16 / 9)
  assert.ok(rig.camera.position.z > 17.9 && Math.abs(rig.camera.position.x - 2.2) < 0.01)
  const optics = new Optics(commonUniforms())
  optics.resize(1280, 720, 1)
  optics.pane.reset('glass', 16 / 9)
  optics.pane.update(0.18, 1, 25, 0.1, 0.5)
  assert.ok(optics.pane.cycle > 0)
  optics.post.uniforms.afterglow.value = 1
  optics.reset()
  assert.equal(optics.pane.cycle, 0)
  assert.equal(optics.post.uniforms.afterglow.value, 0)
})
test('v1 inside flag maps to the hood and seat offsets survive a save without touching v1', () => {
  const m = new Map([['liven.1.options', '{"cabin":true,"reduced":true,"density":0.6}']])
  const s = new Saves({
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      m.set(k, v)
    },
  })
  const cfg = s.read()
  assert.equal(cfg.camera, 'hood')
  assert.ok(cfg.reduced && cfg.density === 0.6)
  cfg.camera = 'cabin'
  cfg.seatHeight = 0.2
  cfg.seatDepth = 0.9
  cfg.fov = 79
  s.save(cfg)
  assert.deepEqual(cfg, s.read())
  assert.equal(m.get('liven.1.options'), '{"cabin":true,"reduced":true,"density":0.6}')
})

test('three separate eye points, reverse view release, true parallax and steering ratio', async () => {
  const { seat } = await import('../src/render/camera')
  const { steeringRotation, pillarPoint } = await import('../src/render/interior')
  const rig = new Rig()
  const race = { phase: 'racing', me: { forward: 26, lateral: 0, hit: 0, yawRate: 0 }, cooldown: 0 } as Race
  const p = { x: 0, y: 20, s: 20, spin: 0, h: 0, pitch: 0, roll: 0 }
  const draw = () => rig.update(race, p, 1 / 60, 0, 16 / 9)
  const s = rig.settings
  draw()
  assert.ok(rig.camera.position.z > -14)
  s.camera = 'hood'
  draw()
  assert.ok(rig.camera.position.z < -20.5 && rig.cockpit && !rig.cabin)
  s.camera = 'cabin'
  draw()
  const a = rig.camera.position.clone(),
    pillar = pillarPoint(-1, 0.65).add({ x: p.x, y: 0, z: -p.y }).project(rig.camera)
  assert.ok(rig.cabin && Math.abs(a.x - seat(s).x) < 0.001)
  s.seatHeight = 1
  s.seatDepth = 1
  draw()
  const b = rig.camera.position.clone()
  assert.ok(
    b.z > a.z &&
      b.y > a.y &&
      pillarPoint(-1, 0.65).add({ x: p.x, y: 0, z: -p.y }).project(rig.camera).distanceTo(pillar) > 0.04,
  )
  rig.back = true
  draw()
  assert.ok(!rig.cockpit && rig.camera.getWorldDirection(a).z > 0.95)
  rig.back = false
  draw()
  assert.ok(rig.cabin && b.distanceTo(rig.camera.position) < 0.001)
  assert.equal(steeringRotation(0.125), -1.7)
})

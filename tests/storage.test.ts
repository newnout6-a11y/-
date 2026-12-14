import test from 'node:test'
import assert from 'node:assert/strict'
import { Saves, MAX_IMPORT, defaults } from '../src/ui/storage'
import { scopes, scope } from '../src/ui/history'
import { Progress } from '../src/simulation/progress'
import { PHYSICS } from '../src/physics/cars'
import type { Ghost } from '../src/simulation/ghost'
import { DT } from '../src/physics/vehicle'

const ghost: Ghost = {
  time: 91.42,
  frames: [
    [0, 0, 0, 0, -11],
    [91.42, 0, 0, 0, 2729.68],
  ],
}
const original = {
  format: 'liven.1',
  options: {
    difficulty: 2,
    volume: 0.37,
    reduced: true,
    cabin: true,
    density: 0.61,
    mute: true,
    mode: 'trial',
    fps: true,
    quality: 'low',
  },
  lap: ghost,
}
function make() {
  const map = new Map<string, string>()
  const saves = new Saves({
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
  })
  return { map, saves }
}
test('empty storage and first-party v1 preserve all settings and keep incompatible replays in history', () => {
  const { map, saves } = make()
  assert.deepEqual(saves.read(), defaults())
  assert.equal(saves.profile().books.length, 0)
  assert.equal(
    saves.profile().goals.some((g) => g.open),
    false,
  )
  assert.equal(map.size, 0)
  map.set('liven.1.options', JSON.stringify(original.options))
  map.set('liven.1.lap', JSON.stringify(ghost))
  const migrated = saves.read()
  const { cabin: _, ...options } = original.options
  assert.deepEqual(migrated, { ...defaults(), ...options, camera: 'hood' })
  saves.save(migrated)
  assert.deepEqual(saves.profile().legacy, [ghost.time])
  assert.equal(saves.readGhost('trial'), null)
  assert.equal(map.get('liven.1.lap'), JSON.stringify(ghost))
  assert.equal(map.get('liven.1.options'), JSON.stringify(original.options))
})
test('transfer validates the entire old document before writes and leaves v2 records alone', () => {
  const { map, saves } = make()
  const row = [80, 200, 3, 0, 14]
  const bad = [
    null,
    {},
    { format: 'liven.1', options: null, lap: null },
    { ...original, format: 'liven.2' },
    { ...original, options: { fps: 1 } },
    { ...original, options: { cabin: [] } },
    { ...original, options: { volume: 1.6 } },
    { ...original, options: { unknown: true } },
    ...[
      [row, row],
      [ghost.frames[0], [1, 2]],
      [ghost.frames[0], row, [2, 1, 2, 3, 4], ghost.frames[1]],
      [ghost.frames[0], [ghost.time, 1e50, 1, 1, 0]],
      [ghost.frames[0], [ghost.time, null, 0, 1, 0]],
    ].map((frames) => ({ ...original, lap: { time: ghost.time, frames } })),
  ]
  for (const doc of bad) assert.throws(() => saves.importLegacy(JSON.stringify(doc)))
  assert.throws(() => saves.importLegacy(' '.repeat(MAX_IMPORT + 1)))
  assert.throws(() => saves.importLegacy('not-json'))
  assert.equal(map.size, 0)
  saves.saveGhost(ghost, 'trial')
  saves.importLegacy(JSON.stringify(original))
  saves.importLegacy(JSON.stringify(original))
  assert.equal(saves.read().camera, 'hood')
  assert.deepEqual(saves.profile().legacy, [ghost.time])
  assert.deepEqual(saves.readGhost('trial'), ghost)
  assert.equal(saves.profile().stats.finishes, 0)
  saves.importLegacy(JSON.stringify({ ...original, options: { mode: 'trial', cabin: false }, lap: null }))
  assert.equal(saves.read().camera, 'behind')
})
test('physics, route, car, event and online scope settings and ghosts independently', () => {
  const { saves, map } = make()
  assert.equal(new Set(scopes.map((p) => p.key)).size, scopes.length)
  assert.equal(scope('sprint', 'briz'), PHYSICS + '.docks.sprint.briz')
  for (const [i, s] of scopes.entries()) {
    const value = saves.read(false, s.mode, s.car, s.online)
    value.volume = i * 0.05
    saves.save(value, s.online)
    const frames = structuredClone(ghost)
    frames.time += i
    frames.frames[1][0] = frames.time
    saves.saveGhost(frames, s.mode, s.car, s.online)
  }
  for (const [i, s] of scopes.entries()) {
    assert.equal(saves.read(false, s.mode, s.car, s.online).volume, i * 0.05)
    assert.equal(saves.readGhost(s.mode, s.car, s.online)?.time, 91.42 + i)
    assert.ok(map.has('liven.2.lap.' + s.key))
  }
  const briz = saves.read(false, 'sprint', 'briz')
  briz.bias = 0.57
  briz.balance = -0.12
  saves.paint('briz', { color: 0x404b58, rim: 'graphite', finish: 'satin' })
  saves.save(briz)
  assert.deepEqual(saves.read(), briz)
  assert.equal(saves.entry(briz).look.finish, 'satin')
  assert.equal(saves.look('volna').finish, 'lacquer')
})
test('only a real crossing counts, duplicate notifications are harmless, resets invalidate PB and clean lap', () => {
  const { saves } = make()
  const p = new Progress('sprint')
  assert.equal(saves.lap('sprint', 'volna', p, '1', true), false)
  const finish = (p: Progress) => {
    for (let i = 0; i < p.route.gates; i++) {
      const g = p.rankDistance
      p.advance(g - 0.1, g + 0.1, 0, i * 2 + 2, DT)
    }
  }
  p.resetCar()
  finish(p)
  assert.ok(saves.lap('sprint', 'volna', p, '1', false))
  assert.equal(saves.lap('sprint', 'volna', p, '1', false), false)
  let profile = saves.profile()
  assert.equal(profile.books[0].best, null)
  assert.equal(profile.books[0].total, null)
  assert.equal(profile.goals[0].open, true)
  assert.equal(profile.goals[1].open, false)
  const clean = new Progress('sprint')
  finish(clean)
  saves.lap('sprint', 'briz', clean, '2', true)
  saves.lap('sprint', 'briz', clean, '3', false, true)
  profile = saves.profile()
  assert.equal(profile.books.length, 3)
  assert.deepEqual(profile.stats, { finishes: 3, laps: 3, wins: 1, clean: 2 })
  assert.ok(profile.goals.every((g) => g.open))
})

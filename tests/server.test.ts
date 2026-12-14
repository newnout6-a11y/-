import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier2d-compat'
import { WebSocket } from 'ws'
import { startServer } from '../server/game'
import { Room, code, type Seat } from '../server/room'
import { control, parse } from '../server/protocol'
import { MAX_QUEUE, REJOIN_MS, ROOM_CODE, type ServerMessage } from '../src/net/protocol'
import { neutral } from '../src/physics/vehicle'
import { standardEntry } from '../src/simulation/entry'
import { Driver } from '../src/simulation/driver'

await R.init()

test('protocol rejects fabricated times, malformed or out-of-range inputs, bad setup and duplicate data', () => {
  for (const v of [
    null,
    [],
    false,
    { ...neutral(), hand: 1 },
    { ...neutral(), gas: NaN },
    { ...neutral(), gas: 1.001 },
    { ...neutral(), steer: -1.1 },
  ])
    assert.equal(control(v), false)
  const entry = standardEntry()
  const create = { type: 'create', entry, mode: 'sprint' }
  const input = { type: 'input', round: 1, first: 1, commands: [neutral()] }
  assert.ok(parse(JSON.stringify(input)))
  assert.ok(parse(JSON.stringify(create)))
  for (const o of [
    null,
    'bad',
    {},
    { type: 'finish', time: 1 },
    { ...create, mode: 'trial' },
    { ...create, entry: { ...entry, name: '<img>' } },
    { ...create, entry: { ...entry, setup: { ...entry.setup, mass: 1, car: 'speed' } } },
    { ...input, commands: [] },
    { ...input, first: 1.1 },
    { ...input, first: 0 },
    { ...input, commands: Array(5).fill(neutral()) },
  ]) {
    assert.equal(parse(JSON.stringify(o)), null)
  }
  for (let i = 0; i < 256; i++) assert.match(code(), ROOM_CODE)
})
function fixture(size = 2) {
  const room = new Room('YARD7', 'sprint')
  const messages: ServerMessage[][] = Array.from({ length: size }, () => [])
  const peers = messages.map((inbox) => ({
    send: (e: ServerMessage) => {
      inbox.push(e)
    },
    close() {},
  }))
  const seats = peers.map(
    (peer, i) => room.join(peer, standardEntry(i % 2 ? 'briz' : 'volna', 'Пилот ' + i)) as Seat,
  )
  const start = () => seats.forEach((s) => room.receive(s, { type: 'ready', value: true }, 100))
  return { room, messages, peers, seats, start }
}
test('fixed tick queue, acknowledgements, release, rate-limited reset and expiry are per seat', () => {
  const { room, seats, peers, start } = fixture(4)
  try {
    assert.equal(typeof room.join(peers[0], standardEntry()), 'string')
    start()
    assert.equal(room.stage, 'countdown')
    const s = seats[1]
    const cmd = { type: 'input' as const, round: 1, first: 1, commands: [{ ...neutral(), gas: 1 }] }
    room.receive(s, cmd, 110)
    room.receive(s, cmd, 111)
    room.receive(s, { ...cmd, first: 600 }, 112)
    assert.equal(s.commands.length, 1)
    for (let i = 2; i < 100; i++) room.receive(s, { ...cmd, first: i }, 113)
    assert.equal(s.commands.length, MAX_QUEUE)
    assert.equal(room.race?.ticks, 0)
    room.step(115)
    assert.equal(s.ack, 99)
    assert.equal(s.commands.length,0)
    room.receive(s, { type: 'clear', round: 1 }, 116)
    assert.equal(s.ack, 99)
    assert.equal(s.commands.length, 0)
    assert.equal(s.input.gas, 0)
    for (let i = 1; i < 360; i++) room.step(120 + (i * 1000) / 120)
    assert.equal(room.race!.ticks, 1)
    assert.equal(room.stage, 'racing')
    const before = room.race!.ticks
    room.receive(s, {...cmd,first:104},3130)
    assert.equal(s.ack,103)
    assert.equal(s.commands.length,1)
    room.receive(s, {...cmd,first:100},3131)
    assert.equal(s.commands.length,1)
    assert.equal(room.race!.ticks,before)
    room.step(3133)
    assert.equal(s.ack,104)
    assert.equal(room.race!.ticks,before+1)
    const initialS = room.race!.cars[1].s
    room.receive(s, { type: 'reset', round: 1 }, 3140)
    const recovered = room.race!.cars[1].s
    assert.ok(recovered <= initialS - 3)
    assert.ok(room.race!.cars.every((c) => c.id === 1 || Math.abs(c.s - recovered) >= 7))
    for (let i = 0; i < 4; i++) room.receive(s, { type: 'reset', round: 1 }, 3140)
    assert.equal(room.race!.cars[1].s, recovered)
    assert.ok(room.race!.standings[1].invalid)
    room.drop(s, 3250)
    assert.equal(typeof room.resume(peers[1], s.token + 'x', 3260), 'string')
    assert.equal(room.resume(peers[1], s.token, 3270), s)
    assert.equal(typeof room.resume(peers[1], s.token, 3271), 'string')
    room.drop(s, 3500)
    room.expire(3500 + REJOIN_MS - 1)
    assert.equal(room.race!.standings[1].dnf, false)
    room.expire(3500 + REJOIN_MS)
    assert.equal(room.race!.standings[1].dnf, true)
    assert.equal(typeof room.resume(peers[1], s.token, 3500 + REJOIN_MS + 1), 'string')
  } finally {
    room.dispose()
  }
})
test('expired seats keep their results index until both remaining players request a rematch', () => {
  const { room, seats, start, messages } = fixture(3)
  try {
    start()
    const previous = room.race!
    previous.phase = 'finish'
    previous.standings[0].finish = 25
    previous.standings[1].finish = 26
    previous.standings[2].finish = 27
    room.drop(seats[0], 30000, true)
    room.receive(seats[2], {type:'ready',value:true}, 31000)
    assert.equal(room.round,1)
    assert.equal(room.seats[2],seats[2])
    assert.equal(room.lobby().roster[0].departed,true)
    assert.equal(room.snapshot().progress[2].finish,27)
    room.receive(seats[1],{type:'ready',value:true},32000)
    assert.equal(room.round,2)
    assert.equal(room.seats.length,2)
    assert.equal(room.seats[1],seats[2])
    assert.equal(messages[2].filter(m=>m.type==='joined').at(-1)!.seat,1)
    assert.equal(room.stage,'countdown')
  }finally { room.dispose() }
})

test('two controllers drive real physics and receive the same immutable finish, then restart with a new sequence', () => {
  const { room, seats, start, messages } = fixture()
  try {
    start()
    const r = room.race!
    const drivers = r.cars.map((c) => new Driver(c))
    for (let i = 0; i < 120 * 75 && r.active; i++) {
      for (const [id, s] of seats.entries()) {
        room.receive(
          s,
          {
            type: 'input',
            first: s.last + 1,
            round: room.round,
            commands: [drivers[id].control(r.cars[id], r.cars)],
          },
          100 + (i * 1000) / 120,
        )
      }
      room.step(100 + (i * 1000) / 120)
    }
    for (const p of r.standings) {
      assert.ok(p.finish && p.finish > 19 && p.finish < 70)
      assert.equal(p.next, 16)
      assert.equal(p.sectors[0].length, 3)
    }
    assert.equal(room.stage, 'finish')
    const end = messages.map((a) => a.filter((m) => m.type === 'frame').at(-1)!.frame)
    assert.deepEqual(end[0], end[1])
    assert.ok(end[0].time > 0)
    assert.equal(end[0].phase, 'finish')
    start()
    assert.equal(room.round, 2)
    assert.equal(room.stage, 'countdown')
    assert.equal(seats[0].last, 0)
    room.receive(seats[0], { type: 'input', first: 1, round: 1, commands: [neutral()] }, 75000)
    assert.equal(seats[0].last, 0)
    assert.equal(r.standings[0].next, 1)
  } finally {
    room.dispose()
  }
})
test(
  'the live HTTP + WebSocket service handles unknown codes, four seats, private tokens and protocol errors',
  { timeout: 16000 },
  async () => {
    const service = await startServer({ port: 0 })
    const connections: WebSocket[] = []
    const base = '127.0.0.1:' + service.port
    try {
      assert.equal((await fetch('http://' + base + '/api/health')).status, 200)
      for (const path of [
        '/server/main.mjs',
        '/package.json',
        '/assets/..%5cserver%5cmain.mjs',
        '/.git/config',
      ])
        assert.equal((await fetch('http://' + base + path)).status, 404)
      const attach = async () => {
        const peer = new WebSocket('ws://' + base + '/ws')
        connections.push(peer)
        const inbox: ServerMessage[] = []
        peer.on('message', (m) => {
          const msg: ServerMessage = JSON.parse(m.toString())
          if (msg.type === 'ping') peer.send(JSON.stringify({ type: 'pong', nonce: msg.nonce }))
          else inbox.push(msg)
        })
        await new Promise<void>((ok, no) => {
          peer.once('open', ok)
          peer.once('error', no)
        })
        return {
          send(v: unknown) {
            peer.send(typeof v === 'string' ? v : JSON.stringify(v))
          },
          async next<T extends ServerMessage['type']>(type: T) {
            const end = Date.now() + 2500
            while (Date.now() < end) {
              const idx = inbox.findIndex((m) => m.type === type)
              if (idx >= 0) return inbox.splice(idx, 1)[0] as Extract<ServerMessage, { type: T }>
              await new Promise((ok) => setTimeout(ok, 12))
            }
            throw Error('No ' + type)
          },
        }
      }
      const first = await attach(),
        entry = standardEntry()
      first.send('invalid')
      assert.match((await first.next('error')).message, /команда/)
      first.send({ type: 'join', code: 'WRNG7', entry })
      assert.match((await first.next('error')).message, /не найдена/)
      first.send({ type: 'create', entry, mode: 'race' })
      const owner = await first.next('joined')
      const ids = [owner.seat],
        tokens = [owner.token]
      const peers = [first]
      for (let i = 1; i <= 4; i++) {
        const next = await attach()
        next.send({ type: 'join', code: owner.room.code, entry: standardEntry('briz', 'Пилот ' + i) })
        if (i === 4) {
          assert.match((await next.next('error')).message, /заняты/)
          break
        }
        peers.push(next)
        const msg = await next.next('joined')
        ids.push(msg.seat)
        tokens.push(msg.token)
        assert.ok(!JSON.stringify(msg.room).includes(owner.token))
      }
      assert.equal(new Set(tokens).size, 4)
      assert.deepEqual(ids, [0, 1, 2, 3])
      for (const peer of peers) peer.send({ type: 'ready', value: true })
      const states = await Promise.all(peers.map((p) => p.next('frame')))
      assert.ok(states.every((m) => m.frame.phase === 'countdown' && m.frame.cars.length === 4))
      first.send({ type: 'finish', time: 1 })
      assert.match((await first.next('error')).message, /команда/)
      assert.ok(service.rooms.get(owner.room.code)!.race?.standings.every((p) => p.finish === null))
    } finally {
      for (const client of connections) client.terminate()
      await service.close()
    }
  },
)

import { randomBytes, randomInt } from 'node:crypto'
import { Race } from '../src/simulation/race'
import { neutral, type Controls } from '../src/physics/vehicle'
import { MAX_CARS, type Entry } from '../src/simulation/entry'
import type { OnlineMode } from '../src/simulation/events'
import {
  MAX_QUEUE,
  REJOIN_MS,
  SNAPSHOT_STEPS,
  type ClientMessage,
  type ServerMessage,
  type Lobby,
} from '../src/net/protocol'
import { frame } from '../src/net/state'

export type Connection = { send: (event: ServerMessage) => void; close: () => void }
export const code = () =>
  Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')
export class Seat {
  readonly token = randomBytes(24).toString('hex')
  readonly entry: Entry
  peer: Connection | null
  ready = false
  rtt: number | null = null
  ping = 0
  samples:number[]=[]
  expires = 0
  departed = false
  input = neutral()
  commands: { n: number; control: Controls }[] = []
  ack = 0
  last = 0
  lastTick = -100
  constructor(peer: Connection, entry: Entry) {
    this.peer = peer
    const {
      name,
      look: { color, rim, finish },
      setup: { car, balance, bias, stability, sensitivity, profile },
    } = entry
    this.entry = {
      name: name.trim(),
      look: { color, rim, finish },
      setup: { car, balance, bias, stability, sensitivity, profile },
    }
  }
  clear() {
    this.input = neutral()
    this.commands.length = 0
    this.ack = this.last
  }
  reset() {
    this.clear()
    this.ack = this.last = 0
    this.lastTick = -100
    this.ready = false
  }
}
export class Room {
  readonly seats: Seat[] = []
  readonly code: string
  readonly mode: OnlineMode
  race?: Race
  round = 0
  tick = 0
  contacts = 0
  private touching = new Set<number>()
  private deadline = Infinity
  private activeSince = 0
  constructor(id: string, mode: OnlineMode) {
    this.code = id
    this.mode = mode
  }
  get stage(): Lobby['stage'] {
    const phase = this.race?.phase
    return phase === 'racing' || phase === 'countdown' || phase === 'finish' ? phase : 'lobby'
  }
  lobby(): Lobby {
    return {
      code: this.code,
      mode: this.mode,
      stage: this.stage,
      round: this.round,
      roster: this.seats.map((s) => ({ entry: s.entry, connected: !!s.peer, departed:s.departed, ready: s.ready, rtt: s.rtt })),
    }
  }
  private broadcast(m: ServerMessage) {
    for (const seat of this.seats) seat.peer?.send(m)
  }
  announce() {
    this.broadcast({ type: 'room', room: this.lobby() })
  }
  private welcome(s: Seat) {
    s.peer?.send({
      type: 'joined',
      token: s.token,
      seq: s.last,
      seat: this.seats.indexOf(s),
      room: this.lobby(),
    })
  }
  join(peer: Connection, entry: Entry): Seat | string {
    if (this.stage !== 'lobby') return 'Race already in progress'
    if (this.seats.length >= MAX_CARS) return 'All seats taken'
    const s = new Seat(peer, entry)
    this.seats.push(s)
    this.welcome(s)
    this.announce()
    return s
  }
  resume(peer: Connection, token: string, now: number): Seat | string {
    const s = this.seats.find((t) => t.token === token)
    if (!s || s.departed || s.expires <= now || s.peer) return 'Seat unavailable or rejoin window expired'
    s.peer = peer
    s.expires = 0
    s.rtt = null
    s.samples=[]
    s.ping=0
    s.clear()
    this.welcome(s)
    this.announce()
    if (this.race) peer.send({ type: 'frame', frame: this.snapshot() })
    return s
  }
  drop(s: Seat, now: number, leave = false) {
    if (!s.peer) return
    s.peer = null
    s.clear()
    s.ready = false
    s.expires = leave ? now : now + REJOIN_MS
    if (leave) this.expire(now)
    this.announce()
  }
  expire(now: number) {
    // A seat cannot be renumbered during a live race. Only re-pack the grid
    // while in the lobby or immediately before a rematch.
    for (let j = this.seats.length - 1; j >= 0; j--) {
      const seat = this.seats[j]
      if (seat.peer || seat.expires > now || seat.departed) continue
      seat.departed = true
      if (this.stage === 'lobby') {
        this.seats.splice(j, 1)
        for (const remaining of this.seats) this.welcome(remaining)
        this.announce()
      } else if (this.race) {
        const p = this.race.standings[j]
        if (!p.dnf && p.finish === null) {
          p.dnf = true
          this.race.cars[j].body.setEnabled(false)
        }
        this.announce()
      }
    }
    if (this.stage==='finish'&&this.seats.some(s=>s.departed)) this.begin(now)
    return this.seats.every((s) => !s.peer && s.expires <= now)
  }
  private begin(now: number) {
    const next = this.seats.filter(s=>!s.departed)
    if (next.length<2 || !next.every(s=>!!s.peer && s.ready)) return false
    // Keep the old finish grid intact until the next round actually starts.
    this.seats.splice(0,this.seats.length,...next)
    this.race ??= new Race()
    this.race.reset(
      this.mode,
      'countdown',
      this.seats.map((s) => s.entry),
    )
    this.round++
    this.tick = this.contacts = 0
    this.deadline = Infinity
    this.touching.clear()
    this.activeSince = now
    for (const s of this.seats) {
      s.reset()
      this.welcome(s)
    }
    this.announce()
    this.broadcast({ type: 'frame', frame: this.snapshot() })
    return true
  }
  receive(s: Seat, m: ClientMessage, now: number) {
    if (!s.peer) return
    if (m.type === 'ready') {
      if (this.stage !== 'lobby' && this.stage !== 'finish') return
      s.ready = m.value
      if (!this.begin(now)) this.announce()
      return
    }
    if (m.type === 'pong') {
      if (m.nonce === s.ping && s.ping > 0) {
        const elapsed = Math.max(0, now - s.ping)
        s.samples.push(elapsed)
        if(s.samples.length>5)s.samples.shift()
        const times=[...s.samples].sort((a,b)=>a-b)
        s.rtt=Math.round(times[Math.floor((times.length-1)/2)])
        s.ping = 0
      }
      return
    }
    const r = this.race
    if (!r || !r.active || !('round' in m) || m.round !== this.round) return
    const id = this.seats.indexOf(s)
    if (r.standings[id].dnf || r.standings[id].finish !== null) return
    if (m.type === 'clear' || m.type === 'reset') {
      s.clear()
      if (m.type === 'reset') r.returnToRoad(id)
      return
    }
    if (m.type !== 'input' || m.first <= s.last || m.first > s.last + 1 + MAX_QUEUE) return
    if (m.first !== s.last + 1) {
      // A missing flush must not strand the seat. Discard queued input and
      // acknowledge the hole without simulating any extra ticks.
      s.clear()
      s.ack = s.last = m.first - 1
    }
    // A burst can fill the input buffer, but it cannot advance simulation time.
    for (const cmd of m.commands) s.commands.push({ control: cmd, n: ++s.last })
    while (s.commands.length > MAX_QUEUE) s.ack = s.commands.shift()!.n
  }
  pulse(now: number) {
    for (const s of this.seats)
      if (s.peer) {
        if (!s.ping || now - s.ping > 3500) {
          s.ping = Math.max(1, Math.round(now))
          s.peer.send({ type: 'ping', nonce: s.ping })
        }
      }
    this.announce()
  }
  snapshot() {
    return frame(
      this.race!,
      this.round,
      this.tick,
      this.seats.map((s) => s.input),
      this.seats.map((s) => s.ack),
      this.contacts,
    )
  }
  step(now: number) {
    const r = this.race
    if (!r || !r.active || now < this.activeSince) return
    this.tick++
    const controls = this.seats.map((s) => {
      // Before the lights go out only the latest pedal/steering state matters.
      // Waiting through a backlog from shader warm-up would delay the start.
      const command = r.phase === 'countdown' ? s.commands.pop() : s.commands.shift()
      if(r.phase==='countdown') s.commands.length=0
      if (command) {
        s.input = command.control
        s.ack = command.n
        s.lastTick = this.tick
      }
      if (!s.peer || this.tick - s.lastTick > 36) s.input = neutral()
      return s.input
    })
    const before = r.phase
    r.stepMany(controls)
    if (r.phase === 'racing') {
      // Count unique Rapier car pairs, excluding contacts with the static rails.
      for (let i = 0; i < r.cars.length; i++)
        for (let j = i + 1; j < r.cars.length; j++) {
          const id = i * MAX_CARS + j
          let touching = false
          r.world.contactPair(r.cars[i].body.collider(0), r.cars[j].body.collider(0), (manifold) => {
            if (manifold.numSolverContacts() > 0) touching = true
          })
          if (touching && !this.touching.has(id)) this.contacts++
          if (touching) this.touching.add(id)
          else this.touching.delete(id)
        }
      if (r.standings.some((p) => p.finish !== null)) this.deadline = Math.min(this.deadline, r.time + 120)
      if (r.time > Math.min(900, this.deadline)) {
        for (const p of r.standings) if (p.finish === null) p.dnf = true
      }
    }
    if (before !== r.phase) this.announce()
    if (this.tick % SNAPSHOT_STEPS === 0 || before !== r.phase)
      this.broadcast({ type: 'frame', frame: this.snapshot() })
  }
  dispose() {
    this.race?.world.free()
    this.race = undefined
  }
}

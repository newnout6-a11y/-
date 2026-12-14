import { DT, interpolate, neutral, type Controls, type Pose } from '../physics/vehicle'
import { angle, clamp } from '../math'
import type { Race } from '../simulation/race'
import { carPose, restoreCar, type Frame } from './state'
import { SEND_STEPS, type ClientMessage } from './protocol'

type Pending = { seq: number; input: Controls }
type Tail = { tick: number; poses: Pose[] }
export function remotePose(buffer: Tail[], at: number, id: number) {
  const first = buffer[0],
    last = buffer.at(-1)
  if (!first || !last) return null
  const next = buffer.findIndex((b) => b.tick >= at)
  if (next < 0) return last.poses[id]
  if (next === 0) return first.poses[id]
  const a = buffer[next - 1],
    b = buffer[next]
  const p = a.poses[id],
    q = b.poses[id]
  if (Math.hypot(q.x - p.x, q.y - p.y) > 6) return q
  return interpolate(p, q, clamp((at - a.tick) / (b.tick - a.tick)))
}

// The client only predicts motion. Gates, eligibility, finish and order are
// replaced from the authoritative frame and never advanced by a prediction.
export class Prediction {
  readonly race: Race
  private readonly send: (m: ClientMessage) => void
  private controls: Controls[] = []
  private batch: Pending[] = []
  private pending: Pending[] = []
  private buffer: Tail[] = []
  private offset = { x: 0, y: 0, h: 0 }
  private since = 0
  private displayTick = -1
  private round = 0
  private sequence = 0
  private acknowledged = 0
  private replayed = 0
  private resets = 0
  private corrections = 0
  private maxError = 0
  private lastError: number | null = null
  private maxJump = 0
  private stale = false
  last?: Frame
  connected = false
  constructor(race: Race, send: (m: ClientMessage) => void) {
    this.race = race
    this.send = send
    race.visual = (i, pose) => this.visual(i, pose)
  }
  restart(round: number, seq: number) {
    this.batch = []
    this.buffer = []
    this.pending = []
    this.last = undefined
    this.round = round
    this.sequence = this.acknowledged = seq
    this.displayTick = -1
    this.since = 0
    this.offset = { x: 0, y: 0, h: 0 }
    this.connected = true
    this.stale = false
    this.controls = this.race.cars.map(neutral)
  }
  private flush() {
    if (this.batch.length === 0) return
    this.send({
      type: 'input',
      round: this.round,
      first: this.batch[0].seq,
      commands: this.batch.map((x) => x.input),
    })
    this.batch = []
  }
  clear(reset = false) {
    if (this.connected && this.round) {
      this.flush()
      this.send({ type: reset ? 'reset' : 'clear', round: this.round })
    }
    this.pending = []
    this.batch = []
    if (reset) this.resets++
  }
  private simulate(input: Controls) {
    const r = this.race
    if (r.phase !== 'racing' || r.progress.finish !== null || r.progress.dnf) return
    for (const c of r.cars) {
      if (c.body.isEnabled()) c.drive(c === r.me ? input : this.controls[c.id])
    }
    r.world.step()
    for (const c of r.cars) if (c.body.isEnabled()) c.sync()
  }
  tick(input: Controls) {
    const f = this.last,
      r = this.race
    if (!f || !this.connected || !r.active) return
    this.since += DT
    if (this.since > 0.38) {
      if (!this.stale) this.clear()
      this.stale = true
      return
    }
    const target = f.tick + this.since / DT - 10
    this.displayTick += clamp(1 + (target - this.displayTick) * 0.08, 0.75, 1.25)
    if (r.phase === 'countdown') r.phaseTime = Math.min(2.999, f.phaseTime + this.since)
    else r.time = f.time + this.since
    if (r.progress.finish !== null || r.progress.dnf || r.paused) return
    const cmd = { seq: ++this.sequence, input }
    this.pending.push(cmd)
    this.batch.push(cmd)
    if (this.batch.length >= SEND_STEPS) this.flush()
    while (this.pending.length > 90) this.pending.shift()
    this.simulate(input)
    const decay = Math.exp(-DT * 19)
    this.offset.x *= decay
    this.offset.y *= decay
    this.offset.h *= decay
  }
  accept(f: Frame) {
    const r = this.race
    if (f.round !== this.round || (this.last && f.tick <= this.last.tick) || f.cars.length !== r.cars.length)
      return false
    const before = r.me.pose(),
      had = this.last,
      base = this.offset
    this.last = f
    this.since = 0
    this.stale = false
    this.acknowledged = f.ack[r.player]
    this.pending = this.pending.filter((c) => c.seq > this.acknowledged)
    this.controls = f.controls
    this.buffer.push({ tick: f.tick, poses: f.cars.map(carPose) })
    if (this.buffer.length > 7) this.buffer.shift()
    if (!had || Math.abs(this.displayTick - f.tick) > 36) this.displayTick = f.tick - 10
    r.phase = f.phase
    r.time = f.time
    r.ticks = f.ticks
    r.phaseTime = f.phaseTime
    r.cooldowns = f.cooldowns.slice()
    r.authorityOrder = f.order
    for (const c of r.cars) {
      const p = f.progress[c.id]
      Object.assign(r.standings[c.id], p)
      restoreCar(c, f.cars[c.id], !p.dnf && p.finish === null)
    }
    if(r.progress.finish!==null || r.progress.dnf) {
      this.batch=[]
      this.pending=[]
    } else if (r.phase === 'racing') {
      for (const command of this.pending) {
        this.simulate(command.input)
        this.replayed++
      }
    }
    if (!r.active) r.paused = false
    const dx = before.x - r.me.x,
      dy = before.y - r.me.y,
      displacement = Math.hypot(dx, dy)
    // Reset, hard pause and the finish clamp intentionally discard local
    // motion. Report these discontinuities separately from normal corrections.
    const valid = had && had.phase === 'racing' && f.phase==='racing' && !r.paused && !r.progress.dnf
        && r.progress.finish===null && f.tick - had.tick < 32 && r.cooldown <= 0.88
    this.lastError=valid?displacement:null
    if (had && !valid) this.maxJump=Math.max(this.maxJump,displacement)
    if (valid) {
      this.corrections++
      this.maxError = Math.max(this.maxError, displacement)
    }
    this.offset =
      valid && displacement < 2.3
        ? {
            x: clamp(base.x + dx, -1.1, 1.1),
            y: clamp(base.y + dy, -1.1, 1.1),
            h: clamp(base.h + angle(before.h - r.me.h), -0.085, 0.085),
          }
        : { x: 0, y: 0, h: 0 }
    return true
  }
  private visual(id: number, p: Pose): Pose {
    if (!this.last || this.last.phase === 'finish') return p
    if (id !== this.race.player) return remotePose(this.buffer, this.displayTick, id) ?? p
    const { x, y, h } = this.offset
    return { ...p, x: p.x + x, y: p.y + y, h: p.h + h }
  }
  report() {
    const f = this.last
    return {
      round: this.round,
      seq: this.sequence,
      ack: this.acknowledged,
      pending: this.pending.length,
      frames: this.buffer.length,
      replayed: this.replayed,
      corrections: this.corrections,
      maxError: this.maxError,
      lastError:this.lastError,
      maxJump:this.maxJump,
      connected: this.connected,
      stale: this.stale,
      resets: this.resets,
      order: f?.order,
      authoritative: f?.cars.map(carPose),
      contacts: f?.contacts,
      tick: f?.tick,
      serverTime: f?.time,
      finish: f?.progress.map((p) => p.finish),
      gates: f?.progress.map((p) => p.next),
      dnf: f?.progress.map((p) => p.dnf),
      interpolation: this.displayTick,
    }
  }
}

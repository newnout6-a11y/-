import type R from '@dimforge/rapier2d-compat'
import { clamp, short } from '../math'
import { Car, DT, interpolate, makeWorld, neutral, type Pose, type Controls } from '../physics/vehicle'
import { events, route, INTRO, type Mode } from './events'
import { MAX_CARS, standardEntry, type Entry } from './entry'
import { Driver } from './driver'
import { sample, type Sample, type Ghost } from './ghost'
import { Progress } from './progress'
import { LENGTH } from './track'

export type { Mode } from './events'
export type Phase = 'menu' | 'intro' | 'countdown' | 'racing' | 'finish'
export { INTRO } from './events'
export const GRID = [
  [-11, 2.2],
  [-7, -2.2],
  [-3, 2.2],
  [1, -2.2],
]
export const DRIVERS = ['You', 'Vega', 'Reed', 'Porcelain']

export class Race {
  world: R.World
  cars: Car[] = []
  standings: Progress[] = []
  rivals: Driver[] = []
  phase: Phase = 'menu'
  mode: Mode = 'race'
  paused = false
  time = 0
  phaseTime = 0
  ticks = 0
  cooldowns: number[] = []
  entries: Entry[] = []
  player = 0
  network = false
  visual?: (id: number, p: Pose) => Pose
  authorityOrder: number[] | null = null
  testing = false
  mounted = standardEntry()
  get cooldown() {
    return this.cooldowns[this.player] ?? 0
  }
  get course() {
    return route(this.mode)
  }
  get setup() {
    return this.mounted.setup
  }
  set setup(value) {
    this.mounted.setup = value
  }
  difficulty = 1
  best: Ghost | null = null
  newBest = false
  private recording: Sample[] = []
  private sampleEvery = 6
  onBest?: (g: Ghost) => void
  onLap?: (progress: Progress) => void
  previousBest: number | null = null

  constructor() {
    this.world = makeWorld()
    this.reset('race', 'menu')
  }
  get me() {
    return this.cars[this.player]
  }
  get progress() {
    return this.standings[this.player]
  }
  get lapTime() {
    return this.time - this.progress.lapStart
  }
  get active() {
    return this.phase !== 'menu' && this.phase !== 'finish'
  }

  reset(mode: Mode, phase: Phase = 'intro', grid?: Entry[], player = 0) {
    if (grid && (grid.length < 2 || grid.length > MAX_CARS || !grid[player])) throw RangeError('Invalid grid')
    this.authorityOrder = null
    this.network = !!grid
    this.player = grid ? player : 0
    if (this.mode !== mode || grid) this.best = null
    this.previousBest = this.best?.time ?? null
    this.mode = mode
    this.phase = phase
    this.time = this.ticks = this.phaseTime = 0
    this.paused = this.newBest = false
    this.cars.forEach((c) => this.world.removeRigidBody(c.body))
    const colors = [0xf3f4f0, 0x2864ad, 0xf29121, 0xb31426]
    this.entries =
      grid ??
      Array.from({ length: events[mode].drivers }, (_, i) =>
        i === 0
          ? this.mounted
          : standardEntry(mode === 'sprint' && i === 1 ? 'briz' : 'volna', DRIVERS[i], colors[i]),
      )
    this.cars = this.entries.map((entry, i) => {
      const [s, d] = GRID[i]
      return new Car(this.world, i, this.course.start + s, d, entry.setup)
    })
    this.cooldowns = this.cars.map(() => 0)
    this.standings = this.cars.map(() => new Progress(mode))
    this.rivals = grid
      ? []
      : this.cars.map((c) => new Driver(c, [0.96, 0.87, 0.9, 0.93][c.id] + (this.difficulty - 1) * 0.065))
    this.recording = [sample(0, this.me, 0)]
    this.sampleEvery = 6
  }
  pause(value: boolean) {
    if (this.active) this.paused = value
  }
  returnToRoad(id = this.player) {
    const car = this.cars[id],
      progress = this.standings[id]
    if (
      !car ||
      this.phase !== 'racing' ||
      this.paused ||
      this.cooldowns[id] > 0 ||
      progress.finish !== null ||
      progress.dnf
    )
      return false
    let s = car.s - 3
    for (let i = 0; i < 5; i++) {
      if (!this.cars.some((c) => c !== car && Math.abs(short(s, c.s, LENGTH)) < 7)) break
      s -= 14
    }
    car.place(s, 0)
    progress.resetCar()
    this.cooldowns[id] = 1
    return true
  }
  order(): Car[] {
    if (this.authorityOrder) return this.authorityOrder.map((id) => this.cars[id])
    const distance = (c: Car) => Math.min(c.s, this.standings[c.id].rankDistance)
    return [...this.cars].sort((a, b) => {
      const off = Number(this.standings[a.id].dnf) - Number(this.standings[b.id].dnf)
      if (off) return off
      const first = this.standings[a.id].finish,
        second = this.standings[b.id].finish
      if (first !== null || second !== null) return (first ?? Infinity) - (second ?? Infinity)
      return distance(b) - distance(a)
    })
  }
  step(input: Controls) {
    this.advance((car) =>
      car === this.me ? input : (this.rivals[car.id]?.control(car, this.cars) ?? neutral()),
    )
  }
  stepMany(commands: readonly Controls[]) {
    this.advance((car) => commands[car.id] ?? neutral())
  }
  private advance(control: (car: Car) => Controls) {
    if (!this.active || this.paused) return
    this.phaseTime += DT
    if (this.phase === 'intro' && this.phaseTime + 1e-8 >= INTRO) {
      this.phase = 'countdown'
      this.phaseTime = 0
    }
    if (this.phase === 'countdown' && this.phaseTime + 1e-8 >= 3) {
      this.phase = 'racing'
      this.phaseTime = 0
    }
    if (this.phase !== 'racing') return
    this.time = ++this.ticks * DT
    for (const car of this.cars) {
      const id = car.id
      this.cooldowns[id] = Math.max(0, this.cooldowns[id] - DT)
      if (this.network && (this.standings[id].dnf || this.standings[id].finish !== null)) {
        if (car.body.isEnabled()) car.body.setEnabled(false)
        continue
      }
      car.drive(control(car))
    }
    this.world.step()
    for (const car of this.cars) {
      const prog = this.standings[car.id]
      if (this.network && (prog.dnf || prog.finish !== null)) continue
      car.sync()
      prog.contact(car.wallTouch ? DT : 0, car.wallTouch ? car.speed * DT : 0, car.hit)
      const lap = prog.laps.length
      const completed = prog.advance(car.prev.s, car.s, car.on.d, this.time, DT)
      if (car !== this.me || this.network) continue
      if (completed) {
        const time = prog.laps[lap]
        const crossing = interpolate(car.prev, car, clamp(1 - (this.time - prog.lapStart) / DT))
        this.recording.push(sample(time, crossing, lap))
        if (prog.valid[lap] && (!this.best || time < this.best.time)) {
          this.best = { time, frames: this.recording }
          this.newBest = true
          this.onBest?.(this.best)
        }
        this.onLap?.(prog)
        this.recording = [sample(0, crossing, lap + 1)]
        this.sampleEvery = 6
      } else if (this.ticks % this.sampleEvery === 0) {
        // Even a lap longer than 15 minutes should have a continuous replay.
        if (this.recording.length >= 18000) {
          this.recording = this.recording.filter((_, i) => i % 2 === 0)
          this.sampleEvery *= 2
        }
        this.recording.push(sample(this.lapTime, car, lap))
      }
    }
    if (this.network) {
      if (this.standings.every((p) => p.finish !== null || p.dnf)) {
        this.phase = 'finish'
        this.phaseTime = 0
      }
    } else if (this.progress.finish !== null) {
      this.phase = 'finish'
      this.phaseTime = 0
      this.time = this.progress.finish
    }
  }
}

export class Stepper {
  private left = 0
  reset() {
    this.left = 0
  }
  // Place each tick at its midpoint on the DOM high-resolution clock. On a
  // stalled frame only the last 250 ms are simulated, so keys cannot back up.
  frame(seconds: number, step: (at: number) => void, endMs = 0) {
    this.left += clamp(seconds, 0, 0.25)
    while (this.left + 1e-10 >= DT) {
      step(endMs - 1000 * (this.left - DT * 0.5))
      this.left -= DT
    }
    return clamp(this.left / DT)
  }
}

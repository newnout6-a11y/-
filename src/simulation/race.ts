import type R from '@dimforge/rapier2d-compat'
import { clamp, short } from '../math'
import { Car, DT, interpolate, makeWorld, type Controls } from '../physics/vehicle'
import { stock } from '../physics/cars'
import { Driver } from './driver'
import { sample, type Sample, type Ghost } from './ghost'
import { Progress } from './progress'
import { LENGTH } from './track'

export type Mode = 'race' | 'trial'
export type Phase = 'menu' | 'intro' | 'countdown' | 'racing' | 'finish'
export const INTRO = 1.65
export const GRID = [
  [-11, 2.2],
  [-7, -2.2],
  [-3, 2.2],
  [1, -2.2],
]
export const DRIVERS = ['Вы', 'Вега', 'Норд', 'Иней']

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
  cooldown = 0
  difficulty = 1
  setup = stock()
  best: Ghost | null = null
  newBest = false
  private recording: Sample[] = []
  private sampleEvery = 6
  onBest?: (g: Ghost) => void

  constructor() {
    this.world = makeWorld()
    this.reset('race', 'menu')
  }
  get me() {
    return this.cars[0]
  }
  get progress() {
    return this.standings[0]
  }
  get lapTime() {
    return this.time - this.progress.lapStart
  }
  get active() {
    return this.phase !== 'menu' && this.phase !== 'finish'
  }

  reset(mode: Mode, phase: Phase = 'intro') {
    this.mode = mode
    this.phase = phase
    this.time = this.ticks = this.phaseTime = this.cooldown = 0
    this.paused = this.newBest = false
    this.cars.forEach((c) => this.world.removeRigidBody(c.body))
    this.cars = (mode === 'race' ? GRID : [GRID[0]]).map(
      ([s, d], i) => new Car(this.world, i, s, d, i === 0 ? this.setup : stock()),
    )
    this.standings = this.cars.map(() => new Progress())
    this.rivals = this.cars.map(
      (c) => new Driver(c, [0.96, 0.87, 0.9, 0.93][c.id] + (this.difficulty - 1) * 0.065),
    )
    this.recording = [sample(0, this.me, 0)]
    this.sampleEvery = 6
  }
  pause(value: boolean) {
    if (this.active) this.paused = value
  }
  returnToRoad() {
    if (this.phase !== 'racing' || this.paused || this.cooldown > 0) return
    let s = this.me.s - 3
    for (let i = 0; i < 5; i++) {
      if (!this.cars.some((c) => c.id > 0 && Math.abs(short(s, c.s, LENGTH)) < 7)) break
      s -= 14
    }
    this.me.place(s, 0)
    this.progress.resetCar()
    this.cooldown = 1
  }
  order() {
    const distance = (c: Car) => Math.min(c.s, this.standings[c.id].rankDistance)
    return [...this.cars].sort((a, b) => {
      const first = this.standings[a.id].finish,
        second = this.standings[b.id].finish
      if (first !== null || second !== null) return (first ?? Infinity) - (second ?? Infinity)
      return distance(b) - distance(a)
    })
  }
  step(input: Controls) {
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
    this.cooldown = Math.max(0, this.cooldown - DT)
    for (const car of this.cars) {
      car.drive(car.id === 0 ? input : this.rivals[car.id].control(car, this.cars))
    }
    this.world.step()
    for (const car of this.cars) {
      car.sync()
      const prog = this.standings[car.id]
      prog.contact(car.wallTouch ? DT : 0, car.wallTouch ? car.speed * DT : 0, car.hit)
      const lap = prog.laps.length
      const completed = prog.advance(car.prev.s, car.s, car.on.d, this.time, DT)
      if (car.id !== 0) continue
      if (completed) {
        const time = prog.laps[lap]
        const crossing = interpolate(car.prev, car, clamp(1 - (this.time - prog.lapStart) / DT))
        this.recording.push(sample(time, crossing, lap))
        if (prog.valid[lap] && (!this.best || time < this.best.time)) {
          this.best = { time, frames: this.recording }
          this.newBest = true
          this.onBest?.(this.best)
        }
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
    if (this.progress.finish !== null) {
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

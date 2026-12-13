import { GATES, HALF, LENGTH } from './track'

export const LAPS = 3
const interval = LENGTH / GATES
export class Progress {
  next = 1
  lapStart = 0
  laps: number[] = []
  finish: number | null = null
  wrongFor = 0
  invalid = false
  wallTime = 0
  wallDistance = 0
  valid: boolean[] = []
  clean: boolean[] = []
  incident = false
  contact(seconds: number, distance: number, impact: number) {
    this.wallTime += seconds
    this.wallDistance += distance
    if (impact > 0.035 || this.wallTime > 0.12) this.incident = true
    if (this.wallTime > 0.68 || this.wallDistance > 12) this.invalid = true
  }
  resetCar() {
    this.incident = this.invalid = true
  }
  get rankDistance() {
    return this.next * interval
  }
  get bestLap() {
    return this.laps.length ? Math.min(...this.laps) : null
  }

  advance(before: number, after: number, d: number, time: number, dt: number) {
    if (this.finish !== null) return false
    const ds = after - before
    this.wrongFor = ds < -dt * 1.3 ? this.wrongFor + dt : Math.max(0, this.wrongFor - dt * 3)
    const gate = this.next * interval
    if (ds <= 0 || ds > dt * 95 || Math.abs(d) > HALF || before >= gate || after < gate) return false
    const complete = this.next++ % GATES === 0
    if (complete) {
      const crossing = time - (dt * (after - gate)) / ds
      this.laps.push(crossing - this.lapStart)
      this.valid.push(!this.invalid)
      this.clean.push(!this.incident && !this.invalid)
      this.invalid = this.incident = false
      this.wallTime = this.wallDistance = 0
      this.lapStart = crossing
      if (this.laps.length === LAPS) this.finish = crossing
    }
    return complete
  }
}

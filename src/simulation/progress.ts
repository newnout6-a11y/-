import { GATES, HALF, LENGTH } from './track'

export const LAPS = 3
const interval = LENGTH / GATES
export class Progress {
  next = 1
  lapStart = 0
  laps: number[] = []
  finish: number | null = null
  wrongFor = 0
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
      this.lapStart = crossing
      if (this.laps.length === LAPS) this.finish = crossing
    }
    return complete
  }
}

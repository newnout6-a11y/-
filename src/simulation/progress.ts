import { HALF } from './track'
import { events, route, type Mode, type Route } from './events'
export { LAPS } from './events'

export class Progress {
  next = 1
  lapStart = 0
  laps: number[] = []
  sectors: number[][] = []
  current: number[] = []
  splitStart = 0
  finish: number | null = null
  wrongFor = 0
  invalid = false
  wallTime = 0
  wallDistance = 0
  valid: boolean[] = []
  clean: boolean[] = []
  incident = false
  dnf = false
  readonly route: Route
  readonly limit: number
  constructor(mode: Mode = 'race') {
    this.route = route(mode)
    this.limit = events[mode].laps
  }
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
    return this.route.start + this.next * (this.route.length / this.route.gates)
  }
  get bestLap() {
    const times = this.laps.filter((_, i) => this.valid[i])
    return times.length ? Math.min(...times) : null
  }
  advance(before: number, after: number, d: number, time: number, dt: number) {
    if (this.finish !== null || this.dnf || !Number.isFinite(before + after + d + time + dt) || dt <= 0)
      return false
    const ds = after - before
    this.wrongFor = ds < -dt * 1.3 ? this.wrongFor + dt : Math.max(0, this.wrongFor - dt * 3)
    const gate = this.rankDistance
    if (ds <= 0 || ds > dt * 95 || Math.abs(d) > HALF || before >= gate || after < gate) return false
    const crossing = time - (dt * (after - gate)) / ds
    const n = ((this.next++ - 1) % this.route.gates) + 1
    if (n === this.route.splits[this.current.length]) {
      this.current.push(crossing - this.splitStart)
      this.splitStart = crossing
    }
    if (n !== this.route.gates) return false
    this.laps.push(crossing - this.lapStart)
    this.sectors.push(this.current)
    this.current = []
    this.valid.push(!this.invalid)
    this.clean.push(!this.incident && !this.invalid)
    this.invalid = this.incident = false
    this.wallTime = this.wallDistance = 0
    this.lapStart = crossing
    if (this.limit && this.laps.length === this.limit) this.finish = crossing
    return true
  }
}

import { angle, clamp, damp, short, smooth, square } from '../math'
import { type Car, type Controls, lock, DT } from '../physics/vehicle'
import { grip, LENGTH, road, water } from './track'

interface Line {
  d: number
  speed: number
}

// Each driver evaluates reachable corner speeds and distances under braking.
// Nothing in this class changes the vehicle's position, velocity or grip.
export class Driver {
  lane: number
  line: Line
  readonly pace: number
  private stuck = 0
  private reversing = 0
  private wait = 0
  private hold = 0
  private pass = 0
  private reaction: number

  constructor(car: Car, pace = 1) {
    this.lane = car.on.d
    this.line = { d: this.lane, speed: 0 }
    this.pace = pace
    this.reaction = [0, 0.2, 0.32, 0.13][car.id] ?? 0
  }

  private plan(me: Car, others: Car[]) {
    const s = me.s,
      d = me.on.d,
      v = Math.max(0, me.forward)
    const ahead = road(s + 26 + 0.4 * v).k
    const pref = [0, -1.6, 1.9, -0.28][me.id] ?? 0
    const turn = clamp(ahead * 86, -1, 1)
    let lane = pref + turn * 1.55
    if (water(s + 26, lane) > 0.6) lane -= Math.sign(lane) * 3
    let speed = 59 * this.pace
    this.hold = Math.max(0, this.hold - 0.075)
    for (const car of others) {
      if (car === me) continue
      const dist = short(s, car.s, LENGTH)
      const dx = car.on.d - d
      if (dist < -4 || dist > 42) continue
      if (dist > 0 && dist < 19 && Math.abs(dx) < 2.75 && v + 1 > car.forward) {
        const open = (side: number) => {
          const goal = car.on.d + 3.55 * side
          return (
            Math.abs(goal) <= 5.85 &&
            !others.some(
              (next) =>
                next !== me &&
                next !== car &&
                Math.abs(short(s + 6, next.s, LENGTH)) < 12 &&
                Math.abs(goal - next.on.d) < 2.55,
            )
          )
        }
        if (!this.hold) {
          const side = Math.abs(dx) > 0.3 ? -Math.sign(dx) : car.on.d >= 0 ? -1 : 1
          const which = open(side) ? side : open(-side) ? -side : 0
          if (which) {
            this.pass = car.on.d + 3.55 * which
            this.hold = 2.7
          }
        }
        if (dist < 8 && Math.abs(dx) < 2.22)
          speed = Math.min(speed, Math.max(3, car.forward + (dist - 6.25) * 2.5))
      }
      if (
        Math.abs(dist) < 6.4 &&
        Math.abs(dx) < 2.82 &&
        (!this.hold || Math.abs(this.pass - car.on.d) < 2.72)
      ) {
        const side = dx > 0 ? -1 : 1
        this.pass = clamp(car.on.d + 3.1 * side, -5.7, 5.7)
        this.hold = 0.68
      }
    }
    if (this.hold > 0) lane = this.pass
    // Integrate the braking budget on the actual stretch before each bend.
    let budget = 0
    for (let dist = 0; dist <= 240; dist += 6) {
      const pos = s + dist
      const k = road(pos).k
      const w = water(pos, lane),
        a = grip(w)
      if (Math.abs(k) > 0.0025) {
        const radius = Math.max(22, 1 / Math.abs(k) - lane * Math.sign(k))
        const cornerSq = radius * a * 0.8 * square(this.pace)
        speed = Math.min(speed, Math.sqrt(cornerSq + budget))
      }
      if (dist > 5 + v * 0.24) budget += 12 * a * 0.76
    }
    this.line = { d: clamp(lane, -5.85, 5.85), speed }
  }

  control(me: Car, others: Car[]): Controls {
    this.reaction -= DT
    if (this.reaction > 0) return { gas: 0, brake: 0, steer: 0, hand: false }
    if (--this.wait <= 0) {
      this.plan(me, others)
      this.wait = 9
    }
    const v = Math.max(0, me.forward),
      s = me.s
    const reach = 5.3 + v * 0.54
    this.lane = damp(this.lane, this.line.d, 2.45, DT)
    const goal = road(s + reach, this.lane)
    const error = angle(Math.atan2(goal.x - me.x, goal.y - me.y) - me.h)
    const wrong = Math.abs(angle(me.h - me.on.h))
    this.stuck = v < 1.1 || wrong > 2.3 ? this.stuck + DT : 0
    if (this.stuck > 1.7 && this.reversing <= 0) {
      this.reversing = 1.35
      this.stuck = 0
    }
    if (this.reversing > 0) {
      this.reversing -= DT
      if (me.blockedReverse && me.forward < 0.5) return { gas: 0, brake: 0, steer: 0, hand: false }
      return { gas: 0, brake: 1, steer: -Math.sign(error), hand: false }
    }
    const sideSlip = Math.atan2(me.lateral, v + 2)
    const curvature = (2 * Math.sin(clamp(error - sideSlip * 0.62, -1.55, 1.55))) / reach
    const steer = clamp(
      (Math.atan(curvature * me.spec.wheelbase) + (curvature * v - me.yawRate) * 0.027) /
        lock(v, me.spec.wheelbase),
      -1,
      1,
    )
    const target = this.line.speed * (1 - 0.79 * smooth(0.37, 1.24, wrong))
    const delta = target - v
    const coasting = (me.spec.drag * v * v + 0.48) / (11.5 - 0.139 * v)
    return { gas: clamp(delta * 0.6 + coasting), brake: clamp((-delta - 0.18) * 0.45), steer, hand: false }
  }
}

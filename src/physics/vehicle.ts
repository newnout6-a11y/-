import R from '@dimforge/rapier2d-compat'
import { angle, clamp, damp, mix, smooth, square } from '../math'
import { grade, grip, HALF, LENGTH, locate, road, water, type Placement } from '../simulation/track'

export const DT = 1 / 120
export const WHEELBASE = 2.66
export const TYRE = 0.352
const ratios = [0, 17, 27, 38, 49, 59, 69]
export interface Controls {
  gas: number
  brake: number
  steer: number
  hand: boolean
}
export const neutral = (): Controls => ({ gas: 0, brake: 0, steer: 0, hand: false })
export interface Pose {
  x: number
  y: number
  h: number
  s: number
  spin: number
  pitch: number
  roll: number
}
export function interpolate(first: Pose, last: Pose, alpha: number): Pose {
  return {
    x: mix(first.x, last.x, alpha),
    y: mix(first.y, last.y, alpha),
    h: first.h + angle(last.h - first.h) * alpha,
    s: mix(first.s, last.s, alpha),
    spin: mix(first.spin, last.spin, alpha),
    pitch: mix(first.pitch, last.pitch, alpha),
    roll: mix(first.roll, last.roll, alpha),
  }
}
export function makeWorld() {
  const w = new R.World({ x: 0, y: 0 })
  w.timestep = DT
  w.maxCcdSubsteps = 2
  const count = Math.ceil(LENGTH / 2.25)
  for (const side of [-1, 1]) {
    const points = new Float32Array(2 * (count + 1))
    for (let i = 0; i <= count; i++) {
      const at = road((LENGTH * i) / count, HALF * side)
      points[2 * i] = at.x
      points[2 * i + 1] = at.y
    }
    w.createCollider(R.ColliderDesc.polyline(points).setFriction(0.22).setRestitution(0.045))
  }
  return w
}

// Front-wheel angle at full lock. High speed needs a much finer keyboard range.
export function lock(speed: number) {
  return Math.atan((2.66 * 19.5) / (square(speed) + 78)) + 0.007
}

export class Car implements Pose {
  readonly body: R.RigidBody
  readonly id: number
  prev!: Pose
  on!: Placement
  x = 0
  y = 0
  h = 0
  s = 0
  spin = 0
  forward = 0
  lateral = 0
  yawRate = 0
  speed = 0
  steer = 0
  steerAngle = 0
  slip = 0
  wet = 0
  hit = 0
  roll = 0
  pitch = 0
  pitchRate = 0
  rollRate = 0
  throttle = 0
  braking = false
  reverse = 0
  gear = 1
  rpm = 960
  shift = 0
  private predictedSpeed = 0

  constructor(world: R.World, id: number, s: number, d: number) {
    this.id = id
    this.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false))
    world.createCollider(
      R.ColliderDesc.roundCuboid(0.75, 2.035, 0.21).setFriction(0.23).setRestitution(0.12).setMass(1370),
      this.body,
    )
    this.place(s, d)
  }

  place(s: number, d: number, h = road(s).h) {
    const p = road(s, d)
    this.body.setTranslation({ x: p.x, y: p.y }, true)
    this.body.setRotation(-h, true)
    this.body.setLinvel({ x: 0, y: 0 }, true)
    this.body.setAngvel(0, true)
    this.x = p.x
    this.y = p.y
    this.h = h
    this.s = s
    this.on = locate(p, s)
    this.yawRate = this.speed = this.forward = this.lateral = this.predictedSpeed = 0
    this.shift = this.throttle = this.reverse = this.steerAngle = this.steer = this.slip = this.hit = 0
    this.roll = this.pitch = this.rollRate = this.pitchRate = 0
    this.gear = 1
    this.rpm = 960
    this.braking = false
    this.wet = water(s, d)
    this.prev = this.pose()
  }

  pose(): Pose {
    const { x, y, h, s, spin, roll, pitch } = this
    return { x, y, h, s, spin, roll, pitch }
  }

  // A combined-force bicycle model in body coordinates. Rapier integrates the
  // resulting velocities and handles continuous contacts between rigid bodies.
  drive(input: Controls, surface?: number) {
    this.prev = this.pose()
    const v = this.forward,
      u = this.lateral,
      r = this.yawRate,
      abs = Math.abs(v)
    const wet = (this.wet = surface ?? water(this.s, this.on.d))
    const limit = grip(wet)
    const throttle = (this.throttle = damp(this.throttle, input.gas, 17, DT))
    this.steer = damp(this.steer, input.steer, input.steer === 0 ? 14 : 9, DT)
    this.steerAngle = this.steer * lock(v)
    this.reverse = input.brake > 0.5 && v < 0.45 && input.gas < 0.1 ? this.reverse + DT : 0
    const reverseGear = this.reverse > 0.29
    this.shift = Math.max(0, this.shift - DT)
    if (reverseGear || v < -0.85) this.gear = -1
    else if (this.gear < 1) this.gear = 1
    else if (this.shift <= 0) {
      if (this.gear < 6 && abs > ratios[this.gear] * 0.97) {
        this.gear++
        this.shift = 0.112
      }
      if (this.gear > 1 && abs < ratios[this.gear - 1] * 0.82) {
        this.gear--
        this.shift = 0.07
      }
    }
    this.rpm = damp(
      this.rpm,
      clamp((abs / (ratios[this.gear] || 13)) * 7950 + throttle * 590, 970 + throttle * 1560, 8200),
      18,
      DT,
    )
    const power = (10.1 - 0.065 * abs) * throttle * (this.shift > 0.01 ? 0.27 : 1)
    const stopping = reverseGear ? 0 : input.brake * 16.4
    this.braking = stopping > 0.4 || input.hand
    const relative = this.h - this.on.h
    const clearance =
      HALF -
      Math.abs(this.on.d) -
      0.21 -
      Math.abs(Math.cos(relative)) * 0.75 -
      Math.abs(Math.sin(relative)) * 2.035
    const scrape = smooth(0.15, 0.025, clearance) * (0.48 + 0.016 * abs) * v
    const drag = (0.00118 + wet * 0.00022) * v * abs + (0.21 + 0.52 * wet) * clamp(v * 2, -1, 1) + scrape
    const braking = Math.sign(v) * Math.min(abs / DT, stopping + (input.hand ? 4.9 : 0))
    const demand = reverseGear ? -4.45 * clamp((11 + v) / 3) : power - braking
    const a = clamp(demand, -limit, limit)
    const slope = grade(this.s) * Math.cos(this.h - this.on.h)
    const long = a - drag - slope * 9.81
    const frontLoad = clamp(0.52 - this.pitch * 2.1, 0.4, 0.67)
    // Braking and cornering consume the same tyre budget. ABS preserves steering.
    const margin = Math.sqrt(1 - square(clamp(a / limit, -0.955, 0.94)))
    const frontMax = limit * frontLoad * margin
    const rearMax = limit * (1 - frontLoad) * margin * (input.hand ? 0.19 : 1)
    const frontSlip = Math.atan2(u + 1.28 * r, Math.max(3, abs)) - this.steerAngle * clamp(v / 2, -1, 1)
    const rearSlip = Math.atan2(u - 1.38 * r, Math.max(3, abs))
    const front = -frontMax * Math.tanh(frontSlip * 16)
    const rear = -rearMax * Math.tanh(rearSlip * 18)
    const lateral = front + rear
    const yaw = (front * 1.28 - rear * 1.38) / 1.76
    const requested = (Math.tan(this.steerAngle) * v) / WHEELBASE
    const maxYaw = (limit * margin) / Math.max(abs, 5)
    const neutralYaw = clamp(requested, -maxYaw, maxYaw)
    const low = smooth(9, 2.5, abs)
    const restoring = input.hand ? 0.22 : 3.9 + 2.7 * smooth(0.15, 0.65, Math.abs(rearSlip))
    const angular = mix(r + DT * (yaw + (neutralYaw - r) * restoring), damp(r, requested, 16, DT), low)
    const side = mix(u + lateral * DT, damp(u, 1.38 * requested, 18, DT), low)
    const speed = v + long * DT
    const sn = Math.sin(this.h),
      cs = Math.cos(this.h)
    this.body.setLinvel({ x: sn * speed + cs * side, y: cs * speed - sn * side }, true)
    this.body.setAngvel(-clamp(angular, -2.8, 2.8), true)
    this.predictedSpeed = Math.hypot(speed, side)
    this.slip = damp(
      this.slip,
      clamp((Math.abs(rearSlip) - 0.082) * 3.7 + (input.hand ? 0.65 : 0)) * smooth(2, 9, abs),
      12,
      DT,
    )

    // Damped chassis spring response provides load transfer and visual suspension.
    this.rollRate += ((lateral * 0.0036 - this.roll) * 136 - this.rollRate * 15) * DT
    this.pitchRate += ((long * 0.0034 - this.pitch) * 146 - this.pitchRate * 17) * DT
    this.pitch += this.pitchRate * DT
    this.roll += this.rollRate * DT
  }

  sync() {
    const pos = this.body.translation(),
      vel = this.body.linvel()
    this.x = pos.x
    this.y = pos.y
    this.h = -this.body.rotation()
    this.on = locate(pos, this.s)
    this.s = this.on.s
    const sn = Math.sin(this.h),
      cs = Math.cos(this.h)
    this.forward = vel.x * sn + vel.y * cs
    this.lateral = vel.x * cs - vel.y * sn
    this.yawRate = -this.body.angvel()
    this.speed = Math.hypot(vel.x, vel.y)
    this.hit = clamp((this.predictedSpeed - this.speed - 0.7) / 10)
    this.spin += (this.forward * DT) / TYRE
    // A glancing impact scrubs speed. Damp the rebound and let the car slide off
    // the rail even with throttle held. A deliberate turn out is always possible.
    if (Math.abs(this.on.d) > HALF - 2.52) {
      const sign = Math.sign(this.on.d)
      const relative = angle(this.h - this.on.h)
      const target = Math.cos(relative) > -0.045 ? 0 : Math.sign(relative) * Math.PI
      const push = Math.sin(relative) * sign * (this.forward < -0.2 ? -1 : 1)
      const reach = 0.96 + Math.abs(Math.sin(relative)) * 1.55
      if (push > 0.012 && Math.abs(this.on.d) > HALF - reach - 0.16) {
        this.yawRate = damp(this.yawRate, clamp((target - relative) * 6, -3, 3), 32, DT)
        this.body.setAngvel(-this.yawRate, true)
        // With a square-on impact the bumper can be pinned across two contacts.
        // Separating impulse proportional to the remaining torque frees the nose.
        if (push > 0.53 && this.speed < 4 && this.throttle > 0.1 && !this.braking) {
          const n = Math.cos(this.on.h),
            t = Math.sin(this.on.h)
          const kick = Math.max(0, 0.95 + sign * (vel.x * n - vel.y * t))
          this.body.setLinvel({ x: vel.x - sign * n * kick, y: vel.y + sign * t * kick }, true)
        }
      }
    }
  }
}

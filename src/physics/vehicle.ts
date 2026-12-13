import R from '@dimforge/rapier2d-compat'
import { cars, engineForce, stock, type Setup } from './cars'
import { angle, clamp, damp, mix, smooth, square } from '../math'
import { grade, grip, HALF, LENGTH, locate, road, water, type Placement } from '../simulation/track'

export const DT = 1 / 120
export const WHEELBASE = cars.volna.wheelbase
export const TYRE = cars.volna.tyre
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
    w.createCollider(R.ColliderDesc.polyline(points).setFriction(0.56).setRestitution(0.07))
  }
  return w
}

// Front-wheel angle at full lock. High speed needs a much finer keyboard range.
export function lock(speed: number, base: number = WHEELBASE) {
  return Math.atan((base * 19.7) / (square(speed) + 78)) + 0.006
}

// No track frame enters the steering response or yaw controller.
export function steeringAxis(current: number, target: number, speed: number, setup: Setup) {
  const sport = setup.profile === 'sport'
  const low = smooth(15, 3, Math.abs(speed))
  const crossing = current * target < 0
  const centering = Math.abs(target) < Math.abs(current) || !target
  const rate = crossing
    ? 34
    : centering
      ? 33
      : (sport ? 13.8 : 8.6) + 5 * low + 4 * smooth(0.32, 0.74, Math.abs(current))
  const response = damp(current, target, rate * (centering ? 1 : setup.sensitivity), DT)
  return Math.abs(response) < 0.0002 && !target ? 0 : response
}

export class Car implements Pose {
  readonly setup: Setup
  readonly spec: (typeof cars)[keyof typeof cars]
  readonly halfSide: number
  readonly halfLength: number
  readonly radius = 0.205
  wetLeft = 0
  wetRight = 0
  wallTouch = false
  blockedReverse = false
  transfer = 0
  sideLoad = 0
  scrub = 0
  force = 0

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
  wall = 0
  frontSlip = 0
  rearSlip = 0
  reverse = 0
  gear = 1
  rpm = 960
  shift = 0
  private predictedSpeed = 0

  constructor(world: R.World, id: number, s: number, d: number, setup = stock()) {
    this.id = id
    this.setup = setup
    const spec = (this.spec = cars[setup.car])
    this.halfSide = spec.width / 2 - this.radius
    this.halfLength = spec.length / 2 - this.radius
    this.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false))
    world.createCollider(
      R.ColliderDesc.roundCuboid(this.halfSide, this.halfLength, this.radius)
        .setFriction(0.4)
        .setRestitution(0.11)
        .setMass(spec.mass),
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
    this.wall = this.frontSlip = this.rearSlip = this.scrub = this.force = 0
    this.transfer = this.sideLoad = this.spin = 0
    this.blockedReverse = this.wallTouch = false
    this.gear = 1
    this.rpm = 960
    this.braking = false
    this.wetLeft = this.wetRight = this.wet = water(s, d)
    this.prev = this.pose()
  }

  pose(): Pose {
    const { x, y, h, s, spin, roll, pitch } = this
    return { x, y, h, s, spin, roll, pitch }
  }

  get clearance() {
    const a = this.h - this.on.h
    return (
      HALF -
      Math.abs(this.on.d) -
      this.radius -
      Math.abs(Math.cos(a)) * this.halfSide -
      Math.abs(Math.sin(a)) * this.halfLength
    )
  }

  private transmission(input: Controls) {
    const v = this.forward,
      abs = Math.abs(v)
    const ratios = this.spec.gears
    if (input.brake < 0.08) this.blockedReverse = false
    else if (v > 0.65 || input.gas > 0.1) this.blockedReverse = true
    this.reverse =
      !this.blockedReverse && input.brake > 0.42 && v < 0.45 && input.gas < 0.1 ? this.reverse + DT : 0
    const backing = this.reverse > 0.27
    this.shift = Math.max(0, this.shift - DT)
    if (backing || v < -0.8) this.gear = -1
    else if (this.gear < 1) this.gear = 1
    else if (!this.shift) {
      if (this.gear < 6 && abs > ratios[this.gear] * 0.972) {
        this.gear++
        this.shift = 0.095
      } else if (this.gear > 1 && abs < ratios[this.gear - 1] * 0.794) {
        this.gear--
        this.shift = 0.061
      }
    }
    const request = backing ? input.brake : input.gas * (1 - smooth(0.04, 0.34, input.brake))
    this.throttle = damp(this.throttle, request, request < this.throttle ? 32 : 17, DT)
    const rpm = (abs / (ratios[this.gear] || 13)) * 7950
    this.rpm = damp(this.rpm, clamp(rpm + this.throttle * 130, 970 + this.throttle * 1920, 8200), 25, DT)
    const torque = engineForce(this.setup.car, this.gear, this.rpm)
    const power = (torque / this.spec.mass) * this.throttle * (this.shift > 0.009 ? 0.21 : 1)
    const pedal = backing ? 0 : input.brake
    this.braking = pedal > 0.03 || input.hand
    const stop = Math.sign(v) * Math.min(abs / DT, pedal * 16.5 + (input.hand ? 5.1 : 0))
    const motor = backing
      ? -this.throttle * 4.8 * clamp((11 + v) / 3)
      : power * (1 - smooth(0.08, 0.58, pedal))
    this.force = motor * this.spec.mass
    return { motor, stop }
  }

  // Two lateral slip angles, four contact patches. Integrate in body axes,
  // then let Rapier resolve collisions and rotation in world space.
  drive(input: Controls, surface?: number) {
    this.prev = this.pose()
    const v = this.forward,
      u = this.lateral,
      r = this.yawRate,
      abs = Math.abs(v)
    const { setup, spec } = this
    const f = spec.wheelbase * (1 - spec.frontLoad),
      b = spec.wheelbase * spec.frontLoad
    const relative = this.h - this.on.h,
      cs = Math.cos(relative),
      sn = Math.sin(relative)
    const half = spec.track * 0.5
    const patch = (axle: number, offset: number) =>
      surface ?? water(this.s + axle * cs - offset * sn, this.on.d + axle * sn + offset * cs)
    const fl = patch(f, -half),
      fr = patch(f, half),
      rl = patch(-b, -half),
      rr = patch(-b, half)
    this.wetLeft = (fl + rl) * 0.5
    this.wetRight = (fr + rr) * 0.5
    const wet = (this.wet = (this.wetLeft + this.wetRight) * 0.5)
    const limit = grip(wet) * spec.grip
    this.steer = steeringAxis(this.steer, clamp(input.steer, -1, 1), abs, setup)
    const progressive =
      setup.profile === 'sport' ? 1 : 1 - 0.17 * smooth(8, 22, abs) * (1 - Math.abs(this.steer))
    this.steerAngle = this.steer * progressive * lock(v, spec.wheelbase)
    const { motor, stop } = this.transmission(input)
    const frontSlip = (this.frontSlip =
      Math.atan2(u + f * r, Math.max(3, abs)) - this.steerAngle * clamp(v / 2, -1, 1))
    const rearSlip = (this.rearSlip = Math.atan2(u - b * r, Math.max(3, abs)))
    const frontLoad = clamp(spec.frontLoad - this.transfer, 0.35, 0.716)
    const left = clamp(0.5 + this.sideLoad, 0.27, 0.73)
    const frontDemand = motor * spec.frontDrive - stop * (input.hand ? 0.23 : setup.bias)
    const rearDemand = motor - stop - frontDemand
    let traction = 0,
      lateral = 0,
      yawMoment = 0
    const tyre = (
      wetness: number,
      offset: number,
      load: number,
      want: number,
      slip: number,
      axle: number,
    ) => {
      const isFront = axle > 0
      // Load sensitivity and the adjustable roll stiffness balance.
      const peak =
        grip(wetness) *
        spec.grip *
        load *
        (1.075 - 0.3 * load) *
        (1 + (isFront ? 1 : -1) * setup.balance * 0.05)
      const long = clamp(want, -0.947 * peak, 0.947 * peak)
      const capacity = Math.sqrt(Math.max(0, peak * peak - long * long))
      const sliding = 1 - 0.16 * smooth(0.095, 0.4, Math.abs(slip))
      const side =
        -capacity * Math.tanh(slip * (isFront ? 17 : 19)) * sliding * (!isFront && input.hand ? 0.14 : 1)
      const drag = wetness * abs * abs * 0.00022 * load
      const force = long - Math.sign(v) * drag
      traction += force
      lateral += side
      yawMoment += side * axle - force * offset
    }
    tyre(fl, -half, frontLoad * left, frontDemand * 0.5, frontSlip, f)
    tyre(fr, half, frontLoad * (1 - left), frontDemand * 0.5, frontSlip, f)
    tyre(rl, -half, (1 - frontLoad) * left, rearDemand * 0.5, rearSlip, -b)
    tyre(rr, half, (1 - frontLoad) * (1 - left), rearDemand * 0.5, rearSlip, -b)
    // Prolonged rubbing against the barrier dissipates energy. Gradually
    // unweight the contact once the body leaves it. Never rotate to road heading.
    const pressure = smooth(0.087, 0.005, this.clearance)
    const pinch = smooth(0.05, 0.66, this.wall)
    const rub = pressure * (0.52 + abs * 0.012 + pinch * 2.2) * v
    const drag = spec.drag * v * abs + (0.19 + 0.46 * wet) * clamp(v * 2, -1, 1) + rub
    const long = traction - drag - grade(this.s) * cs * 9.81
    const requested = (Math.tan(this.steerAngle) * v) / spec.wheelbase
    const margin = Math.sqrt(1 - square(clamp(traction / limit, -0.95, 0.95)))
    const maxYaw = (limit * margin) / Math.max(abs, 5)
    const target = clamp(requested, -maxYaw, maxYaw)
    const low = smooth(9, 2.5, abs)
    const settling = smooth(0.42, 0, Math.abs(input.steer)) * smooth(5, 16, abs)
    const restoring = input.hand
      ? 0.19
      : 0.65 + setup.stability * (4.6 + settling * 5.2 + smooth(0.075, 0.35, Math.abs(rearSlip)) * 6)
    const angular = mix(
      r + DT * (yawMoment / spec.inertia + (target - r) * restoring),
      damp(r, requested, 17, DT),
      low,
    )
    const side = mix(u + lateral * DT, damp(u, b * requested, 19, DT), low)
    let speed = v + long * DT
    if (Math.abs(v) < 0.13 && this.braking && motor >= 0 && Math.abs(speed) < 0.2) speed = 0
    const sin = Math.sin(this.h),
      cos = Math.cos(this.h)
    this.body.setLinvel({ x: sin * speed + cos * side, y: cos * speed - sin * side }, true)
    this.body.setAngvel(-clamp(angular, -2.8, 2.8), true)
    this.predictedSpeed = Math.hypot(speed, side)
    this.slip = damp(
      this.slip,
      clamp((Math.abs(rearSlip) - 0.068) * 4 + (input.hand ? 0.68 : 0)) * smooth(2, 9, abs),
      12,
      DT,
    )
    this.scrub = damp(this.scrub, clamp((Math.abs(frontSlip) - 0.048) * 6) * smooth(2, 12, abs), 12, DT)
    this.transfer = damp(this.transfer, clamp(long, -15, 14) * 0.0102, 12, DT)
    this.sideLoad = damp(this.sideLoad, lateral * 0.012, 9, DT)
    this.rollRate += ((lateral * 0.0038 - this.roll) * 136 - this.rollRate * 15) * DT
    this.pitchRate += ((clamp(long, -22, 16) * 0.0038 - this.pitch) * 146 - this.pitchRate * 17) * DT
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
    this.hit = clamp((this.predictedSpeed - this.speed - 0.55) / 10)
    this.spin += (this.forward * DT) / this.spec.tyre
    this.wallTouch = this.clearance < 0.025
    this.wall = this.wallTouch
      ? Math.min(2, this.wall + DT)
      : Math.max(0, this.wall - DT * (this.clearance < 0.13 ? 0.4 : 3))
  }
}

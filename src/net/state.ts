import { type Car, type Controls, type Pose } from '../physics/vehicle'
import { locate } from '../simulation/track'
import type { Race } from '../simulation/race'
import type { Progress } from '../simulation/progress'
import type { Stage } from './protocol'

// Keep a compact, ordered set of all integrator inputs including suspension,
// gearbox, yaw, slip filters, reverse latch and wheel spin. Rapier transforms
// and velocities must be restored too, before replaying another fixed step.
const scalar = [
  'x',
  'y',
  'h',
  's',
  'spin',
  'roll',
  'pitch',
  'forward',
  'lateral',
  'yawRate',
  'speed',
  'steer',
  'steerAngle',
  'frontSlip',
  'rearSlip',
  'slip',
  'scrub',
  'wet',
  'wetLeft',
  'wetRight',
  'wall',
  'hit',
  'pitchRate',
  'rollRate',
  'transfer',
  'sideLoad',
  'throttle',
  'reverse',
  'gear',
  'rpm',
  'shift',
  'force',
] as const
const flags = ['blockedReverse', 'wallTouch', 'braking'] as const
const fixed = (n: number) => Math.round(n * 1e6) / 1e6
export function snapshotCar(c: Car) {
  const vel = c.body.linvel()
  return [...scalar.map((k) => fixed(c[k])), ...flags.map((k) => Number(c[k])), fixed(vel.x), fixed(vel.y)]
}
export function carPose(a: number[]): Pose {
  const [x, y, h, s, spin, roll, pitch] = a
  return { x, y, h, s, spin, roll, pitch }
}
export function restoreCar(c: Car, values: number[], enabled = true) {
  let i = 0
  for (const k of scalar) c[k] = values[i++]
  for (const k of flags) c[k] = !!values[i++]
  c.on = locate(c, c.s)
  c.prev = c.pose()
  if (enabled !== c.body.isEnabled()) c.body.setEnabled(enabled)
  c.body.setTranslation({ x: c.x, y: c.y }, true)
  c.body.setRotation(-c.h, true)
  c.body.setLinvel({ x: values[i++], y: values[i] }, true)
  c.body.setAngvel(-c.yawRate, true)
}
function standing(p: Progress) {
  return {
    next: p.next,
    lapStart: p.lapStart,
    finish: p.finish,
    dnf: p.dnf,
    valid: [...p.valid],
    clean: [...p.clean],
    laps: [...p.laps],
    sectors: p.sectors.map(s=>s.slice()),
    current: [...p.current],
    incident: p.incident,
    invalid: p.invalid,
    wallTime: fixed(p.wallTime),
    wallDistance: fixed(p.wallDistance),
    wrongFor: fixed(p.wrongFor),
    splitStart: p.splitStart,
  }
}
export type Frame = {
  round: number
  tick: number
  phase: Exclude<Stage, 'lobby'>
  phaseTime: number
  ticks: number
  time: number
  controls: Controls[]
  cars: number[][]
  order: number[]
  progress: ReturnType<typeof standing>[]
  cooldowns: number[]
  ack: number[]
  contacts: number
}
export function frame(
  race: Race,
  round: number,
  tick: number,
  controls: Controls[],
  ack: number[],
  contacts: number,
): Frame {
  return {
    round,
    tick,
    controls,
    ack,
    contacts,
    phase: race.phase as Frame['phase'],
    phaseTime: race.phaseTime,
    ticks: race.ticks,
    time: race.time,
    cars: race.cars.map(snapshotCar),
    progress: race.standings.map(standing),
    order: race.order().map((c) => c.id),
    cooldowns: race.cooldowns.map(fixed),
  }
}

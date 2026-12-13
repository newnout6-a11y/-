import { angle, clamp, mix, smooth, square, wrap, type Point } from '../math'

// Survey coordinates in metres. North is +y (rendered as -z), clockwise headings.
// Each vertex specifies the desired radius of the circular fillet, not a waypoint.
const plan = [
  [0, 0, 0],
  [0, 340, 105],
  [210, 475, 88],
  [292, 630, 100],
  [550, 630, 111],
  [550, 40, 42],
  [466, 40, 42],
  [466, 260, 77],
  [278, 250, 83],
  [242, -185, 102],
  [0, -185, 78],
]
export const HALF = 8.25
export const GATES = 40
export interface Frame extends Point {
  h: number
  k: number
}
export interface Placement extends Frame {
  s: number
  d: number
}
interface Section extends Frame {
  start: number
  end: number
}
const parts: Section[] = []
const heading = (a: number[], b: number[]) => Math.atan2(b[0] - a[0], b[1] - a[1])

let length = 0,
  x = 0,
  y = 0
function section(h: number, k: number, distance: number) {
  if (distance < 1e-5) return
  parts.push({ x, y, h, k, start: length, end: length + distance })
  if (k) {
    x += (Math.cos(h) - Math.cos(h + k * distance)) / k
    y += (Math.sin(h + k * distance) - Math.sin(h)) / k
  } else {
    x += distance * Math.sin(h)
    y += distance * Math.cos(h)
  }
  length += distance
}
for (let i = 1; i < plan.length; i++) {
  const vertex = plan[i]
  const h = heading(plan[i - 1], vertex)
  const turn = angle(heading(vertex, plan[(i + 1) % plan.length]) - h)
  const radius = vertex[2]
  section(h, 0, Math.hypot(vertex[0] - x, vertex[1] - y) - radius * Math.tan(Math.abs(turn) / 2))
  section(h, Math.sign(turn) / radius, Math.abs(turn) * radius)
}
section(0, 0, -y)
export const LENGTH = length
export const BENDS = parts.filter((p, i) => p.k !== 0 && parts[i - 1]?.k !== p.k)
export const HAIRPIN = parts.find((p) => p.k === 1 / 42)!.start
export const EXIT = HAIRPIN - 190
export const ENTRY = EXIT - 202
export const BRIDGE = { start: 355, end: 862 }
export function bridgeJoint(distance: number) {
  const at = wrap(distance, LENGTH)
  if (at < BRIDGE.start + 12 || at >= BRIDGE.end) return -1
  return Math.floor((at - BRIDGE.start - 12) / 24)
}
export const inTunnel = (distance: number) => {
  const s = wrap(distance, LENGTH)
  return s >= ENTRY && s < EXIT
}
export const roof = (s: number) => smooth(ENTRY - 3, ENTRY + 14, s) * smooth(EXIT + 3, EXIT - 12, s)
export function elevation(distance: number) {
  const s = wrap(distance, LENGTH)
  return (
    8.4 * smooth(245, 473, s) * smooth(966, 762, s) -
    2.5 * smooth(ENTRY - 35, ENTRY + 60, s) * smooth(EXIT + 42, EXIT - 60, s)
  )
}
export const grade = (s: number) => (elevation(s + 2) - elevation(s - 2)) / 4
export function sector(distance: number) {
  const s = wrap(distance, LENGTH)
  return s < BRIDGE.start
    ? 'Набережная'
    : s < ENTRY
      ? 'Стальной мост'
      : s < EXIT
        ? 'Тоннель'
        : s < HAIRPIN + 205
          ? 'Шпилька'
          : s < LENGTH - 180
            ? 'Док № 7'
            : 'Набережная'
}

function exact(s: number): Frame {
  const p = parts.find((part) => s <= part.end)!
  const t = s - p.start,
    h = p.h + p.k * t
  return {
    x: p.x + (p.k ? (Math.cos(p.h) - Math.cos(h)) / p.k : Math.sin(h) * t),
    y: p.y + (p.k ? (Math.sin(h) - Math.sin(p.h)) / p.k : Math.cos(h) * t),
    h,
    k: p.k,
  }
}
const size = Math.ceil(LENGTH)
const ds = LENGTH / size
const samples = Array.from({ length: size }, (_, i) => exact(i * ds))
export function road(distance: number, d = 0): Frame {
  const at = wrap(distance, LENGTH) / ds
  const i = Math.floor(at) % size,
    t = at % 1,
    a = samples[i],
    b = samples[(i + 1) % size]
  const h = a.h + angle(b.h - a.h) * t
  return {
    x: mix(a.x, b.x, t) + d * Math.cos(h),
    y: mix(a.y, b.y, t) - d * Math.sin(h),
    h,
    k: mix(a.k, b.k, t),
  }
}

// Local projection prevents a nearby parallel section from stealing the vehicle.
export function locate(p: Point, previous: number): Placement {
  let s = previous
  for (let i = 0; i < 2; i++) {
    const a = road(s)
    const dx = p.x - a.x,
      dy = p.y - a.y
    const c = Math.cos(a.h),
      n = Math.sin(a.h)
    s += clamp((dx * n + dy * c) / (1 - a.k * (dx * c - dy * n)), -3, 3)
  }
  const a = road(s)
  const d = (p.x - a.x) * Math.cos(a.h) - (p.y - a.y) * Math.sin(a.h)
  return { ...a, d, s }
}

// Shared by the tyre model, road vertices, spray and sound. d > 0 is driver's right.
export function water(distance: number, d: number) {
  const s = wrap(distance, LENGTH)
  const film = 0.36 + 0.045 * Math.sin(s * 0.085 + d * 0.3) + 0.035 * Math.sin(d * 1.35 - s * 0.12)
  const ruts = 0.105 * Math.pow(Math.cos((Math.abs(d) - 2.7) * 1.65), 6)
  const inside =
    smooth(HAIRPIN - 95, HAIRPIN - 39, s) *
    smooth(HAIRPIN + 73, HAIRPIN + 37, s) *
    smooth(-0.6, 3.3, d + 0.44 * Math.sin(s * 0.46) + 0.53 * Math.sin(s * 0.18))
  const pool = (along: number, side: number, rx: number, ry: number) =>
    smooth(1, 0.32, square((s - along) / rx) + square((d - side + Math.sin(s * 0.42) * 0.23) / ry))
  const puddles =
    0.52 * pool(181, -3.8, 18, 2.7) +
    0.56 * pool(615, 4, 14, 3) +
    0.6 * pool(LENGTH - 499, -5, 29, 3.7) +
    0.55 * pool(LENGTH - 134, 5, 15, 2.5)
  return mix(clamp(film - ruts + puddles + 0.76 * inside), 0.015, roof(s))
}
export const grip = (wet: number) => 16.1 - 8.2 * wet

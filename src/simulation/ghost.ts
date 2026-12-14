import { angle, clamp, mix } from '../math'
import type { Pose } from '../physics/vehicle'
import { TYRE } from '../physics/cars'
import { LENGTH } from './track'

// Time, world position, heading and unwrapped arc length. Frames are recorded
// from the physics result at 20 Hz, including real spins, slowdowns and detours.
export type Sample = [number, number, number, number, number]
export type Ghost = { time: number; frames: Sample[] }
const rounded = (n: number) => Math.round(n * 1000) / 1000
export function sample(time: number, p: Pose, lap: number): Sample {
  return [rounded(time), rounded(p.x), rounded(p.y), rounded(p.h), rounded(p.s - lap * LENGTH)]
}

// A recorded lap may include a spin, a stop or a trip backwards. Index the
// first frame to reach each new distance without sorting away those detours.
const indices = new WeakMap<Ghost, number[]>()
export function ghostTimeAt(g: Ghost, distance: number): number | null {
  const frames = g.frames
  if (frames.length < 2 || distance < frames[0][4]) return null
  let indicesForLap = indices.get(g)
  if (!indicesForLap) {
    indicesForLap = [0]
    for (let i = 1; i < frames.length; i++) {
      if (frames[i][4] > frames[indicesForLap[indicesForLap.length - 1]][4]) indicesForLap.push(i)
    }
    indices.set(g, indicesForLap)
  }
  let i = 0,
    j = indicesForLap.length
  while (i < j) {
    const k = (i + j) >> 1
    if (frames[indicesForLap[k]][4] < distance) i = k + 1
    else j = k
  }
  if (i === indicesForLap.length) return null
  if (i === 0) return frames[0][0]
  // Use consecutive samples here. A driver who lost ground reached the next
  // metre only after coming back, sometimes several seconds later.
  const index = indicesForLap[i],
    a = frames[index - 1],
    b = frames[index]
  return mix(a[0], b[0], (distance - a[4]) / (b[4] - a[4]))
}

export function replay(g: Ghost, t: number, radius: number = TYRE): Pose | null {
  if (t > g.time || t < 0 || g.frames.length < 2) return null
  let i = 0,
    j = g.frames.length - 1
  while (j - i > 1) {
    const k = (i + j) >> 1
    if (g.frames[k][0] < t) i = k
    else j = k
  }
  const a = g.frames[i],
    b = g.frames[j]
  const f = clamp((t - a[0]) / Math.max(0.001, b[0] - a[0]))
  const s = mix(a[4], b[4], f)
  return {
    x: mix(a[1], b[1], f),
    y: mix(a[2], b[2], f),
    h: a[3] + angle(b[3] - a[3]) * f,
    s,
    spin: s / radius,
    pitch: 0,
    roll: 0,
  }
}

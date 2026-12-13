export const TAU = Math.PI * 2
export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const damp = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt))
export const wrap = (n: number, size: number) => n - Math.floor(n / size) * size
export const angle = (r: number) => wrap(r + Math.PI, TAU) - Math.PI
export const short = (from: number, to: number, period: number) =>
  wrap(to - from + period / 2, period) - period / 2
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const square = (x: number) => x * x
export function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
}
export interface Point {
  x: number
  y: number
}

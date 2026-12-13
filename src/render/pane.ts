import { clamp, mix, randomStream } from '../math'

export type PaneView = 'cover' | 'chase' | 'glass'
export interface Drop {
  x: number
  y: number
  r: number
  vx: number
  vy: number
  age: number
  ttl: number
}
export interface Sweep {
  x: number
  y: number
  a: number
  inner: number
  outer: number
}
export const H = 720

export function blade(width: number, cycle: number): Sweep {
  const t = clamp(cycle / 0.81)
  const swing = 0.5 - 0.5 * Math.cos(t * Math.PI * 2)
  return { x: width * 0.596, y: H * 1.078, a: mix(1.456, -1.13, swing), inner: 107, outer: 680 }
}
export function swept(x: number, y: number, prev: number, w: Sweep) {
  const dx = x - w.x,
    dy = w.y - y
  const r = dx * dx + dy * dy
  if (r < w.inner * w.inner || r > w.outer * w.outer) return false
  const a = Math.atan2(dx, dy)
  return a >= Math.min(prev, w.a) - 0.012 && a <= Math.max(prev, w.a) + 0.012
}

export class Pane {
  drops: Drop[] = []
  trails: Drop[] = []
  width = 1280
  view: PaneView = 'cover'
  clock = 0
  cycle = 0
  wiper = blade(this.width, 0)
  stroke = false
  density = 1
  private spawn = 0
  private rand = randomStream(909)
  private cells = new Map<number, Drop>()

  reset(view: PaneView, aspect: number, prewet = true) {
    this.width = H * aspect
    this.view = view
    this.clock = this.cycle = this.spawn = 0
    this.wiper = blade(this.width, 0)
    this.drops.length = this.trails.length = 0
    const initial = !prewet ? 0 : view === 'cover' ? 1270 : view === 'glass' ? 225 : 16
    for (let i = 0; i < (initial * this.density * aspect) / 1.78; i++) this.fall(true)
  }

  private fall(start = false, heavy = false) {
    const rnd = this.rand
    let x = rnd() * this.width,
      y = rnd() * H
    const away = Math.hypot((x / this.width - 0.5) * 1.46, y / H - 0.46)
    const cover = this.view === 'cover'
    if (away < 0.26 && !cover && rnd() < 0.8) return
    if (
      cover &&
      x > this.width * 0.42 &&
      x < this.width * 0.98 &&
      y > H * 0.36 &&
      y < H * 0.87 &&
      rnd() < 0.82
    )
      return
    const r = 0.78 + Math.pow(rnd(), 8.3) * (cover ? 6.5 : 6.1) + (heavy ? 1.32 : 0)
    this.drops.push({
      x,
      y,
      r,
      vx: 0,
      vy: 0,
      age: start ? 0.8 : 0,
      ttl: (this.view === 'chase' ? 1.95 : 5.7) * (0.44 + 0.95 * rnd()),
    })
  }

  wipeSlider(x0: number, y: number, x1: number, r: number) {
    const inside = (p: Drop) => Math.abs(p.y - y) < r && p.x >= x0 - r && p.x <= x1 + r
    for (const group of [this.trails, this.drops]) for (const d of group) if (inside(d)) d.r = 0
  }

  // Bins contain the largest neighbour in a cell. A merge conserves projected
  // area until a bead grows large enough for gravity to shear off a tail.
  merge() {
    const grid = this.cells
    grid.clear()
    for (const d of this.drops) {
      if (d.r < 1.38) continue
      const id = ((d.x / 18) | 0) + ((d.y / 18) | 0) * 8192
      let best: Drop | undefined
      for (let j = -1; j <= 1 && !best; j++)
        for (let i = -1; i <= 1; i++) {
          const n = grid.get(id + i + j * 8192)
          if (n && n.r > 0 && (n.x - d.x) ** 2 + (n.y - d.y) ** 2 < 0.82 * (n.r + d.r) ** 2) {
            best = n
            break
          }
        }
      if (best) {
        const area = best.r * best.r + d.r * d.r
        const f = (best.r * best.r) / area
        d.x = mix(d.x, best.x, f)
        d.y = mix(d.y, best.y, f)
        d.vy = mix(d.vy, best.vy, f) + 11
        d.r = Math.min(13, Math.sqrt(area))
        d.age = Math.max(d.age, 0.34)
        best.r = 0
      }
      if ((grid.get(id)?.r ?? 0) < d.r) grid.set(id, d)
    }
  }

  update(seconds: number, wet: number, speed: number, yaw: number, spray: number) {
    this.stroke = false
    if (!this.density) {
      this.drops.length = this.trails.length = 0
      this.cycle = 0
      this.wiper = blade(this.width, 0)
      return
    }
    if (seconds <= 0) return
    const steps = Math.ceil(seconds * 60)
    for (let it = 0; it < steps; it++) this.advance(seconds / steps, wet, speed, yaw, spray)
  }
  private advance(dt: number, rain: number, speed: number, yaw: number, spray: number) {
    this.clock += dt
    const prev = this.wiper.a
    const cabin = this.view === 'glass',
      cover = this.view === 'cover'
    if (cabin && (rain > 0.05 || this.cycle > 0.001)) {
      const last = this.cycle
      this.cycle += dt * (0.86 + 0.004 * speed + 0.15 * spray)
      if (this.cycle >= 1) this.cycle = 0
      if ((last === 0 || (last < 0.405 && this.cycle >= 0.405)) && rain > 0.01) this.stroke = true
      this.wiper = blade(this.width, this.cycle)
    }
    const rate = cabin ? 213 + 4.65 * speed : cover ? 318 : 8 + 0.24 * speed
    this.spawn += (dt * this.density * (rain * rate + spray * (cabin ? 337 : 76)) * this.width) / 1280
    while (this.spawn >= 1) {
      if (this.drops.length < 2700) this.fall(false, spray > 0.26 && this.rand() < 0.47)
      this.spawn--
    }
    const w = this.wiper
    const wiping = cabin && Math.abs(prev - w.a) > 0.0001
    this.merge()
    let keep = 0
    for (const d of this.drops) {
      d.age += dt * (rain < 0.01 ? 3.6 : 1)
      if (d.age >= d.ttl || d.r < 0.1) continue
      if (wiping && swept(d.x, d.y, prev, w)) {
        const radius = Math.hypot(d.x - w.x, d.y - w.y)
        if (radius > w.outer - 36 || this.rand() < 0.045) {
          const r = w.outer + this.rand() * 3
          this.trails.push({
            x: w.x + r * Math.sin(w.a),
            y: w.y - r * Math.cos(w.a),
            r: 1.4,
            age: 0,
            ttl: 0.65,
            vx: 0,
            vy: 0,
          })
        }
        continue
      }
      const moving = clamp((d.r - 3.4) / 3.2, 0, 1.55)
      const air = cabin ? speed * 0.97 : cover ? 0 : speed * 1.24
      const ax = (d.x / this.width - 0.5) * air * 1.1 + yaw * 68
      d.vx += (ax * (0.28 + moving) + Math.sin(this.clock * 7 + d.y * 0.07) * moving * 4 - d.vx) * dt * 5
      d.vy += (moving * moving * 66 - air * (0.17 + moving * 1.7) - d.vy) * dt * 3.9
      if (Math.abs(d.vy) + Math.abs(d.vx) > 18 && d.r > 2.4 && this.trails.length < 2300) {
        this.trails.push({
          x: d.x,
          y: d.y,
          r: d.r * (0.16 + this.rand() * 0.18),
          vx: d.vx,
          vy: d.vy,
          ttl: 0.52 + this.rand() * 0.83,
          age: 0,
        })
        d.r -= dt * 0.46
      }
      d.x += d.vx * dt
      d.y += d.vy * dt
      if (d.y < -12 || d.y > H + 12 || d.x < -12 || d.x > this.width + 12) continue
      this.drops[keep++] = d
    }
    this.drops.length = keep
    keep = 0
    for (const d of this.trails) {
      d.age += dt * (rain < 0.01 ? 2.6 : 1)
      if (d.r > 0 && d.age < d.ttl && (!wiping || !swept(d.x, d.y, prev, w))) this.trails[keep++] = d
    }
    this.trails.length = keep
  }
}

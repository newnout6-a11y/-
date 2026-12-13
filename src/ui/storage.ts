import { clamp } from '../math'
import type { Ghost } from '../simulation/ghost'
import { steeringDefaults, type Steering } from '../physics/cars'
import type { Mode } from '../simulation/race'

export interface Settings extends Steering {
  volume: number
  mute: boolean
  density: number
  reduced: boolean
  distance: number
  shake: number
  seatHeight: number
  seatDepth: number
  fov: number
  camera: 'behind' | 'hood' | 'cabin'
  difficulty: number
  quality: 'auto' | 'high' | 'low'
  fps: boolean
  mode: Mode
}
export function defaults(reduced = false): Settings {
  return {
    ...steeringDefaults(),
    volume: 0.48,
    mute: false,
    density: reduced ? 0.58 : 1,
    reduced,
    distance: 7.02,
    shake: 0.65,
    seatHeight: 0.5,
    seatDepth: 0.5,
    fov: 64,
    camera: 'behind',
    difficulty: 1,
    quality: 'auto',
    fps: false,
    mode: 'race',
  }
}
type Store = Pick<Storage, 'getItem' | 'setItem'>
function number(value: unknown, fallback: number, max = 1) {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, 0, max) : fallback
}
export class Saves {
  private key: string
  private storage: Store | null
  failed = false
  constructor(storage: Store | null, diagnostic = false) {
    this.key = diagnostic ? 'liven.test.2.' : 'liven.2.'
    this.storage = storage
  }
  private legacy(key: string) {
    try {
      return JSON.parse(this.storage?.getItem(this.key.replace('.2.', '.1.') + key) ?? 'null')
    } catch {
      return null
    }
  }
  private get(key: string) {
    try {
      return JSON.parse(this.storage?.getItem(this.key + key) ?? 'null')
    } catch {
      return null
    }
  }
  private put(key: string, value: unknown) {
    try {
      if (!this.storage) throw Error()
      this.storage.setItem(this.key + key, JSON.stringify(value))
    } catch {
      this.failed = true
    }
  }
  read(reduced = false) {
    const cfg = defaults(reduced),
      saved = this.get('options') ?? this.legacy('options')
    if (!saved || typeof saved !== 'object') return cfg
    for (const key of ['mute', 'reduced', 'fps'] as const) {
      if (typeof saved[key] === 'boolean') cfg[key] = saved[key]
    }
    if (saved.camera === 'behind' || saved.camera === 'hood' || saved.camera === 'cabin')
      cfg.camera = saved.camera
    else if (saved.cabin === true) cfg.camera = 'hood'
    cfg.shake = number(saved.shake, cfg.shake)
    cfg.distance = Math.max(5.8, number(saved.distance, cfg.distance, 9))
    cfg.seatHeight = number(saved.seatHeight, cfg.seatHeight)
    cfg.seatDepth = number(saved.seatDepth, cfg.seatDepth)
    cfg.fov = Math.max(54, number(saved.fov, cfg.fov, 82))
    if (saved.profile === 'sport') cfg.profile = 'sport'
    cfg.sensitivity = Math.max(0.6, number(saved.sensitivity, 1, 1.5))
    cfg.stability = number(saved.stability, cfg.stability)
    cfg.volume = number(saved.volume, cfg.volume)
    cfg.density = number(saved.density, cfg.density)
    cfg.difficulty = Math.round(number(saved.difficulty, 1, 2))
    if (saved.mode === 'trial') cfg.mode = 'trial'
    if (saved.quality === 'high' || saved.quality === 'low') cfg.quality = saved.quality
    return cfg
  }
  save(settings: Settings) {
    this.put('options', settings)
  }
  readGhost(): Ghost | null {
    const g = this.get('lap')
    if (
      !g ||
      !Number.isFinite(g.time) ||
      g.time < 1 ||
      !Array.isArray(g.frames) ||
      g.frames.length > 18002 ||
      g.frames.length < 2
    )
      return null
    let last = -1
    for (const row of g.frames) {
      if (
        !Array.isArray(row) ||
        row.length !== 5 ||
        !row.every(Number.isFinite) ||
        row[0] < last ||
        row[0] < 0
      )
        return null
      last = row[0]
    }
    return g
  }
  saveGhost(ghost: Ghost) {
    this.put('lap', ghost)
  }
}

export function storage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function clock(t: number | null) {
  if (t === null || !Number.isFinite(t)) return '–:––,–––'
  const s = Math.round(Math.max(0, t) * 1000)
  const m = Math.floor(s / 60000)
  return (
    m + ':' + String(Math.floor(s / 1000) % 60).padStart(2, '0') + ',' + String(s % 1000).padStart(3, '0')
  )
}

import { clamp } from '../math'
import type { Ghost } from '../simulation/ghost'
import { stock, type Setup, type CarId } from '../physics/cars'
import { isMode, type Mode } from '../simulation/events'
import { standardEntry, validLook, type Appearance, type Entry } from '../simulation/entry'
import type { Progress } from '../simulation/progress'
import { scope, scopes, readBook, addLap, timeValue, goals } from './history'

export interface Settings extends Setup {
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
    ...stock(),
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
const record = (obj: unknown): obj is Record<string, unknown> =>
  !!obj && typeof obj === 'object' && !Array.isArray(obj)
const carID = (v: unknown): CarId => (v === 'briz' ? 'briz' : 'volna')
export const MAX_IMPORT = 2 * 1024 * 1024
export function validGhost(g: unknown): g is Ghost {
  if (
    !record(g) ||
    !timeValue(g.time) ||
    g.time < 1 ||
    !Array.isArray(g.frames) ||
    g.frames.length > 18002 ||
    g.frames.length < 2
  )
    return false
  let last = -1
  for (const row of g.frames) {
    if (
      !Array.isArray(row) ||
      row.length !== 5 ||
      !row.every(Number.isFinite) ||
      row[0] < last ||
      row[0] < 0 ||
      row[0] > g.time + 0.002 ||
      Math.abs(row[1]) > 1000 ||
      Math.abs(row[2]) > 1000 ||
      Math.abs(row[3]) > 1000 ||
      Math.abs(row[4]) > 100000
    )
      return false
    last = row[0]
  }
  return g.frames[0][0] === 0 && Math.abs(g.time - last) < 0.002
}
function parseSettings(saved: unknown, reduced: boolean) {
  const cfg = defaults(reduced)
  if (!record(saved)) return cfg
  for (const key of ['mute', 'reduced', 'fps'] as const)
    if (typeof saved[key] === 'boolean') cfg[key] = saved[key]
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
  if (isMode(saved.mode)) cfg.mode = saved.mode
  if (saved.quality === 'high' || saved.quality === 'low') cfg.quality = saved.quality
  cfg.car = carID(saved.car)
  cfg.bias = Math.max(0.5, number(saved.bias, cfg.bias, 0.72))
  if (typeof saved.balance === 'number' && Number.isFinite(saved.balance))
    cfg.balance = clamp(saved.balance, -1, 1)
  return cfg
}
function validLegacy(v: unknown) {
  if (!record(v) || Object.keys(v).length === 0) return false
  return Object.entries(v).every(([k, x]) => {
    if (['mute', 'reduced', 'cabin', 'fps'].includes(k)) return typeof x === 'boolean'
    if (k === 'volume' || k === 'density') return typeof x === 'number' && x >= 0 && x <= 1
    if (k === 'difficulty') return x === 0 || x === 1 || x === 2
    if (k === 'mode') return x === 'race' || x === 'trial'
    if (k === 'quality') return x === 'high' || x === 'low' || x === 'auto'
    return false
  })
}
export class Saves {
  private key: string
  private storage: Store | null
  failed = false
  constructor(storage: Store | null, diagnostic = false) {
    this.key = diagnostic ? 'liven.test.2.' : 'liven.2.'
    this.storage = storage
  }
  private get(key: string, legacy = false): unknown {
    try {
      const value = this.storage?.getItem((legacy ? this.key.replace('.2.', '.1.') : this.key) + key)
      if (!value || value.length > MAX_IMPORT) return null
      return JSON.parse(value)
    } catch {
      return null
    }
  }
  private put(key: string, v: unknown) {
    try {
      if (!this.storage) throw Error()
      this.storage.setItem(this.key + key, JSON.stringify(v))
      return true
    } catch {
      this.failed = true
      return false
    }
  }
  read(reduced = false, mode?: Mode, car?: CarId, online = false) {
    const latest = parseSettings(this.get('options') ?? this.get('options', true), reduced)
    const m = mode ?? latest.mode,
      c = car ?? latest.car
    const custom = this.get('options.' + scope(m, c, online))
    // An unvisited event inherits the current display, audio and car preferences.
    // Once it has a configuration, later changes in other events cannot overwrite it.
    const s = custom ? parseSettings(custom, reduced) : { ...latest }
    if (!custom && c !== latest.car) Object.assign(s, stock(c), this.lastSetup(c))
    return { ...s, mode: m, car: c }
  }
  private lastSetup(car: CarId) {
    const stored = this.get('tune.' + car)
    return stored ? this.entry(parseSettings(stored, false)).setup : stock(car)
  }
  save(settings: Settings, online = false) {
    const { mode, car } = settings
    this.put('options.' + scope(mode, car, online), settings)
    if (!online) {
      this.put('options', settings)
      this.put('tune.' + car, this.entry(settings).setup)
    }
  }
  remember(mode: Mode) {
    this.put('lastEvent', mode)
  }
  last() {
    const m = this.get('lastEvent')
    return isMode(m) ? m : null
  }
  entry(s: Settings, name = 'Вы'): Entry {
    const { profile, sensitivity, stability, bias, balance, car } = s
    return { name, look: this.look(car), setup: { profile, sensitivity, stability, bias, balance, car } }
  }
  look(car: CarId) {
    const a = this.get('paint.' + car)
    return validLook(a) ? a : standardEntry(car).look
  }
  paint(car: CarId, appearance: Appearance) {
    return validLook(appearance) && this.put('paint.' + car, appearance)
  }
  readGhost(mode: Mode = 'race', car: CarId = 'volna', online = false) {
    const g = this.get('lap.' + scope(mode, car, online))
    return validGhost(g) ? g : null
  }
  saveGhost(ghost: Ghost, mode: Mode = 'race', car: CarId = 'volna', online = false) {
    return validGhost(ghost) && this.put('lap.' + scope(mode, car, online), ghost)
  }
  book(mode: Mode, car: CarId, online = false) {
    return readBook(this.get('book.' + scope(mode, car, online)))
  }
  lap(
    mode: Mode,
    car: CarId,
    p: Progress,
    id: string,
    won: boolean,
    online = false,
    index = p.laps.length - 1,
  ) {
    const b = this.book(mode, car, online)
    return addLap(b, p, id, won, index) && this.put('book.' + scope(mode, car, online), b)
  }
  profile() {
    const stats = { finishes: 0, laps: 0, wins: 0, clean: 0 }
    const books = scopes
      .map((s) => ({ ...s, ...this.book(s.mode, s.car, s.online) }))
      .filter((b) => b.laps > 0)
    for (const b of books)
      for (const key of ['finishes', 'laps', 'wins', 'clean'] as const) stats[key] += b[key]
    const imported = this.get('history')
    const times = Array.isArray(imported) ? imported.filter(timeValue) : []
    const legacy = this.get('lap', true)
    if (validGhost(legacy)) times.push(legacy.time)
    return { stats, books, goals: goals(stats), legacy: [...new Set(times)].sort((a, b) => a - b) }
  }
  importLegacy(text: string) {
    if (text.length > MAX_IMPORT) throw Error('Файл больше 2 МБ')
    let doc: unknown
    try {
      doc = JSON.parse(text)
    } catch {
      throw Error('Не удалось прочитать JSON')
    }
    if (
      !record(doc) ||
      doc.format !== 'liven.1' ||
      (doc.options === null && doc.lap === null) ||
      (doc.options !== null && !validLegacy(doc.options)) ||
      (doc.lap !== null && !validGhost(doc.lap))
    ) {
      throw Error('Проверьте файл сохранения ЛИВЕНЬ 1.0')
    }
    const history = this.profile().legacy
    if (doc.lap && !history.includes(doc.lap.time)) history.push(doc.lap.time)
    if (!this.put('history', history)) throw Error('Не удалось сохранить историю')
    if (doc.options) {
      const old = parseSettings(doc.options, false)
      const s = this.read(false, old.mode, 'volna')
      for (const k of [
        'mute',
        'volume',
        'density',
        'difficulty',
        'reduced',
        'fps',
        'quality',
        'camera',
      ] as const) {
        if (record(doc.options) && Object.hasOwn(doc.options, k === 'camera' ? 'cabin' : k))
          Object.assign(s, { [k]: old[k] })
      }
      this.save(s)
      if (this.failed) throw Error('Нет места для настроек')
    }
    return { options: !!doc.options, lap: doc.lap?.time ?? null }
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

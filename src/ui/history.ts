import { PHYSICS, type CarId } from '../physics/cars'
import { events, modes, type Mode } from '../simulation/events'
import type { Progress } from '../simulation/progress'

export const scope = (mode: Mode, car: CarId, online = false) =>
  [PHYSICS, events[mode].course, online ? 'online-' + mode : mode, car].join('.')
export const scopes = modes.flatMap((mode) =>
  (['volna', 'briz'] as const).flatMap((car) =>
    (mode === 'race' || mode === 'sprint' ? [false, true] : [false]).map((online) => ({
      mode,
      car,
      online,
      key: scope(mode, car, online),
    })),
  ),
)

export interface RecordBook {
  finishes: number
  wins: number
  laps: number
  clean: number
  best: number | null
  total: number | null
  splits: number[]
  attempts: string[]
}
export const emptyBook = (): RecordBook => ({
  finishes: 0,
  wins: 0,
  laps: 0,
  clean: 0,
  best: null,
  total: null,
  splits: [],
  attempts: [],
})
export const timeValue = (x: unknown): x is number =>
  typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 86400
export function readBook(value: unknown) {
  const book = emptyBook()
  if (!value || typeof value !== 'object') return book
  const v = value as RecordBook
  for (const k of ['finishes', 'wins', 'laps', 'clean'] as const)
    if (Number.isSafeInteger(v[k]) && v[k] >= 0) book[k] = v[k]
  for (const k of ['best', 'total'] as const) if (timeValue(v[k])) book[k] = v[k]
  if (Array.isArray(v.splits) && v.splits.length === 3 && v.splits.every(timeValue)) book.splits = v.splits
  if (Array.isArray(v.attempts)) book.attempts = v.attempts.filter((s) => typeof s === 'string').slice(-32)
  return book
}
// Store an attempt only once, even after the result screen is rebuilt on reconnect.
export function addLap(book: RecordBook, p: Progress, id: string, won: boolean, index = p.laps.length - 1) {
  const token = id + '/' + index
  if (book.attempts.includes(token) || index < 0 || index >= p.laps.length || !timeValue(p.laps[index]))
    return false
  const sectors = p.sectors[index]
  if (
    sectors?.length !== 3 ||
    !sectors.every(timeValue) ||
    Math.abs(sectors.reduce((s, t) => s + t, 0) - p.laps[index]) > 0.002
  )
    return false
  book.attempts = [...book.attempts.slice(-31), token]
  book.laps++
  if (p.valid[index]) {
    if (p.clean[index]) book.clean++
    if (book.best === null || p.laps[index] < book.best) {
      book.best = p.laps[index]
      book.splits = [...sectors]
    }
  }
  if (p.limit > 0 && index + 1 === p.limit && timeValue(p.finish) && !p.dnf) {
    book.finishes++
    if (won) book.wins++
    if (p.valid.every(Boolean) && (book.total === null || p.finish < book.total)) book.total = p.finish
  }
  return true
}
export function goals(stats: Pick<RecordBook, 'finishes' | 'clean' | 'wins'>) {
  return [
    { name: 'Лайм', condition: 'Финишировать в любом заезде', count: stats.finishes, target: 1 },
    {
      name: 'Бронзовые диски',
      condition: 'Проехать два чистых круга или спринта',
      count: stats.clean,
      target: 2,
    },
    { name: 'Матовый лак', condition: 'Выиграть гонку с соперниками', count: stats.wins, target: 1 },
  ].map((g) => ({ ...g, open: g.count >= g.target }))
}

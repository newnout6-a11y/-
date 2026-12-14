import { LENGTH, GATES } from './track'

export const INTRO = 1.65
export const LAPS = 3
export const courses = {
  port: { name: 'North Quay', start: 0, length: LENGTH, gates: GATES, splits: [13, 26, 40] },
  docks: { name: 'Pier 07', start: 1680, length: 780, gates: 15, splits: [5, 10, 15] },
} as const
export type Route = (typeof courses)[keyof typeof courses]
export const events = {
  race: {
    name: 'Circuit race',
    course: 'port',
    laps: LAPS,
    drivers: 4,
    note: 'Three rivals. Brake before the standing water on the inside of the hairpin.',
  },
  trial: {
    name: 'Time trial',
    course: 'port',
    laps: LAPS,
    drivers: 1,
    note: 'Set a clean lap to unlock a ghost of your fastest line.',
  },
  practice: {
    name: 'Practice',
    course: 'port',
    laps: 0,
    drivers: 1,
    note: 'Unlimited laps, no rivals. Leave through the pause menu.',
  },
  sprint: {
    name: 'Pier sprint',
    course: 'docks',
    laps: 1,
    drivers: 3,
    note: 'From the lock to the pier. Fifteen gates, one finish line.',
  },
} as const
export type Mode = keyof typeof events
export type OnlineMode = 'race' | 'sprint'
export const modes = Object.keys(events) as Mode[]
export function isMode(m: unknown): m is Mode {
  return typeof m === 'string' && Object.hasOwn(events, m)
}
export const route = (m: Mode) => courses[events[m].course]
export const lengthLabel = (m: Mode) => {
  const { length } = route(m)
  return length >= 1000 ? (length / 1000).toFixed(2) + ' km' : length + ' m'
}
export const countLabel = (m: Mode) =>
  m === 'practice' ? 'Unlimited' : m === 'sprint' ? '15 gates' : '3 laps'
export const nextMode = (m: Mode): Mode =>
  (({ race: 'sprint', sprint: 'trial', practice: 'race', trial: 'race' }) as const)[m]

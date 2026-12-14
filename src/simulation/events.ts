import { LENGTH, GATES } from './track'

export const INTRO = 1.65
export const LAPS = 3
export const courses = {
  port: { name: 'Северный порт', start: 0, length: LENGTH, gates: GATES, splits: [13, 26, 40] },
  docks: { name: 'Док № 7', start: 1680, length: 780, gates: 15, splits: [5, 10, 15] },
} as const
export type Route = (typeof courses)[keyof typeof courses]
export const events = {
  race: {
    name: 'Кольцевая гонка',
    course: 'port',
    laps: LAPS,
    drivers: 4,
    note: 'Три соперника. Тормозите до внутренней лужи у шпильки.',
  },
  trial: {
    name: 'На время',
    course: 'port',
    laps: LAPS,
    drivers: 1,
    note: 'Ваша лучшая траектория появится после первого зачётного круга.',
  },
  practice: {
    name: 'Тренировка',
    course: 'port',
    laps: 0,
    drivers: 1,
    note: 'Сколько угодно кругов без соперников. Выход через паузу.',
  },
  sprint: {
    name: 'Спринт в доках',
    course: 'docks',
    laps: 1,
    drivers: 3,
    note: 'От разводного канала до причала. Пятнадцать ворот и один финиш.',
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
  return length >= 1000 ? (length / 1000).toFixed(2).replace('.', ',') + ' км' : length + ' м'
}
export const countLabel = (m: Mode) =>
  m === 'practice' ? 'Без лимита' : m === 'sprint' ? '15 ворот' : '3 круга'
export const nextMode = (m: Mode): Mode =>
  (({ race: 'sprint', sprint: 'trial', practice: 'race', trial: 'race' }) as const)[m]

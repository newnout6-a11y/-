import { stock, type CarId, type Setup } from '../physics/cars'
export const MAX_CARS = 4
export type Finish = 'lacquer' | 'satin' | 'matte'
export type Rim = 'silver' | 'graphite' | 'bronze'
export interface Appearance {
  color: number
  finish: Finish
  rim: Rim
}
export interface Entry {
  name: string
  setup: Setup
  look: Appearance
}
export const palette = [
  [0xf3f4f0, 'Иней'],
  [0xff601f, 'Сигнал'],
  [0x137589, 'Балтика'],
  [0x2864ad, 'Кобальт'],
  [0xb31426, 'Кармин'],
  [0x404b58, 'Графит'],
  [0xbbe24c, 'Лайм'],
] as const
export const factoryLook = (color: number = palette[0][0]): Appearance => ({
  color,
  finish: 'lacquer',
  rim: 'silver',
})
export const standardEntry = (car: CarId = 'volna', name = 'Вы', color?: number): Entry => ({
  name,
  setup: stock(car),
  look: factoryLook(color ?? (car === 'briz' ? palette[1][0] : palette[0][0])),
})
export function validLook(v: unknown): v is Appearance {
  if (!v || typeof v !== 'object') return false
  const a = v as Appearance
  return (
    Number.isInteger(a.color) &&
    a.color >= 0 &&
    a.color <= 0xffffff &&
    ['lacquer', 'satin', 'matte'].includes(a.finish) &&
    ['silver', 'graphite', 'bronze'].includes(a.rim)
  )
}
export function validSetup(v: unknown): v is Setup {
  if (!v || typeof v !== 'object') return false
  const s = v as Setup
  return (
    (s.car === 'volna' || s.car === 'briz') &&
    (s.profile === 'standard' || s.profile === 'sport') &&
    [s.bias, s.balance, s.sensitivity, s.stability].every(Number.isFinite) &&
    s.bias >= 0.5 &&
    s.bias <= 0.72 &&
    Math.abs(s.balance) <= 1 &&
    s.sensitivity >= 0.6 &&
    s.sensitivity <= 1.5 &&
    s.stability >= 0 &&
    s.stability <= 1
  )
}

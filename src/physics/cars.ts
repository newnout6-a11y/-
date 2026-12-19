export const PHYSICS = '2.0'
export const cars = {
  volna: {
    name: 'Kestrel S',
    body: 'Coupé',
    mass: 1370,
    length: 4.56,
    width: 2.01,
    wheelbase: 2.66,
    track: 1.72,
    tyre: 0.352,
    frontLoad: 0.52,
    inertia: 1.82,
    frontDrive: 0.36,
    peakTorque: 436,
    drag: 0.00121,
    grip: 1,
    gears: [0, 17, 27, 38, 49, 59, 69],
    torque: [0.72, 0.84, 0.97, 1, 0.99, 0.96, 0.91, 0.84, 0.74],
  },
  briz: {
    name: 'Mica R',
    body: 'Hatchback',
    mass: 1160,
    length: 4.06,
    width: 1.86,
    wheelbase: 2.49,
    track: 1.58,
    tyre: 0.324,
    frontLoad: 0.59,
    inertia: 1.49,
    frontDrive: 0.76,
    peakTorque: 313,
    drag: 0.00152,
    grip: 0.986,
    gears: [0, 15, 24, 34, 44, 54, 63],
    torque: [0.76, 0.88, 1, 1, 0.97, 0.92, 0.88, 0.83, 0.71],
  },
} as const
export const WHEELBASE = cars.volna.wheelbase
export const TYRE = cars.volna.tyre
export type CarId = keyof typeof cars
export type Steering = {
  profile: 'standard' | 'sport'
  sensitivity: number
  stability: number
}
export const steeringDefaults = (): Steering => ({ profile: 'standard', sensitivity: 1, stability: 0.72 })
export type Setup = Steering & { car: CarId; bias: number; balance: number }
export const stock = (car: CarId = 'volna'): Setup => ({ car, ...steeringDefaults(), bias: 0.61, balance: 0 })

export function engineForce(id: CarId, gear: number, rpm: number) {
  const spec = cars[id]
  const i = Math.min(7, Math.floor(rpm * 0.001))
  const torque =
    spec.peakTorque * (spec.torque[i] + (spec.torque[i + 1] - spec.torque[i]) * (rpm * 0.001 - i))
  // v at 7950 RPM includes gearbox, final drive and tyre radius.
  return (torque * ((7950 * Math.PI) / 30) * 0.91) / (spec.gears[gear] || 13)
}

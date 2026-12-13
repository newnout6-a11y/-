import * as T from 'three'
import { clamp, mix, smooth, TAU, wrap } from '../math'
import { type Car, type Pose, TYRE, WHEELBASE } from '../physics/vehicle'
import { elevation, grade, LENGTH, road, roof } from '../simulation/track'
import { Batch, V, type Vec } from './geometry'
import { Lights } from './glow'
import { beads, detailing, paint } from './paint'
import type { Common } from './atmosphere'

const AXLE = WHEELBASE / 2,
  FRONT = -2.313,
  BACK = 2.282
const INK = 0x111821,
  ALLOY = 0x9dacad,
  RED = 0xff1008
const mixLine = (points: number[][], z: number) => {
  const i = points.findIndex((p) => p[0] >= z)
  if (i <= 0) return points[i === 0 ? 0 : points.length - 1][1]
  const [a, b, c, d] = [points[i - 2] || points[0], points[i - 1], points[i], points[i + 1] || points[i]]
  const t = (z - b[0]) / (c[0] - b[0]),
    h = t * t * (3 - 2 * t)
  return (
    mix(b[1], c[1], h) +
    t *
      (1 - t) *
      (c[0] - b[0]) *
      (((1 - t) * (c[1] - a[1])) / (c[0] - a[0]) - (t * (d[1] - b[1])) / (d[0] - b[0]))
  )
}
const across = (z: number) =>
  mixLine(
    [
      [FRONT, 0.889],
      [-2.13, 0.954],
      [-1.55, 1.008],
      [-1.2, 1.001],
      [-0.68, 0.954],
      [-0.04, 0.938],
      [0.46, 0.959],
      [1.15, 1.034],
      [1.53, 1.047],
      [1.98, 1.024],
      [BACK, 0.937],
    ],
    z,
  )
const shoulder = (z: number) =>
  mixLine(
    [
      [FRONT, 0.604],
      [-2.14, 0.726],
      [-1.54, 0.858],
      [-1.27, 0.862],
      [-0.72, 0.809],
      [0, 0.816],
      [0.4, 0.854],
      [1.23, 0.975],
      [1.77, 0.98],
      [2.1, 0.958],
      [BACK, 0.922],
    ],
    z,
  )
const deck = (z: number) =>
  mixLine(
    [
      [FRONT, 0.66],
      [-2.16, 0.709],
      [-1.46, 0.772],
      [-0.81, 0.847],
      [-0.3, 0.858],
      [0.6, 0.876],
      [1.52, 0.946],
      [1.9, 0.943],
      [2.19, 0.981],
      [BACK, 0.974],
    ],
    z,
  )
function roundOff(z: number, u: number) {
  return z + (0.237 * smooth(-1.68, FRONT, z) - 0.167 * smooth(1.73, BACK, z)) * Math.pow(Math.abs(u), 3.91)
}
function top(z: number, u: number) {
  const t = Math.abs(u)
  const y =
    mix(deck(z), shoulder(z), smooth(0.29, 1, t)) + 0.024 * Math.sin(t * Math.PI) - 0.032 * smooth(0.91, 1, t)
  return V(u * across(z), y, roundOff(z, u))
}
function arch(z: number) {
  const t = Math.abs(Math.abs(z) - AXLE)
  return t < 0.398 ? TYRE + Math.sqrt(0.398 ** 2 - t * t) : mix(TYRE, 0.154, smooth(0.398, 0.429, t))
}
function side(z: number, v: number, dir: number) {
  const high = shoulder(z) - 0.032,
    low = arch(z)
  const y = mix(high, low, v)
  const flare = smooth(0.68, 0.38, Math.abs(Math.abs(z) - AXLE))
  const relief = Math.sin(v * Math.PI) * (0.019 + 0.026 * flare) + 0.01 * Math.sin(v * Math.PI * 2)
  const tuck = 0.062 * smooth(0.65, 0.19, y) * (1 - flare * 0.86)
  return V((across(z) + relief - tuck) * dir, y, roundOff(z, 1))
}
function sideAt(z: number, y: number, dir: number) {
  return side(z, clamp((shoulder(z) - 0.032 - y) / (shoulder(z) - 0.032 - arch(z))), dir)
}
const canopyZ = (z: number) =>
  mixLine(
    [
      [-1.06, 0.832],
      [-0.84, 1.003],
      [-0.39, 1.285],
      [-0.16, 1.353],
      [0.175, 1.389],
      [0.49, 1.366],
      [0.79, 1.302],
      [1.25, 1.127],
      [1.56, 1.016],
      [1.81, 0.922],
    ],
    z,
  )
function cabin(z: number, u: number) {
  const w = mixLine(
    [
      [-1.06, 0.771],
      [-0.32, 0.645],
      [0.22, 0.64],
      [0.66, 0.63],
      [1.45, 0.713],
      [1.81, 0.754],
    ],
    z,
  )
  return V(u * w, canopyZ(z) - (0.039 + 0.037 * smooth(0.7, 1, Math.abs(u))) * u * u, z)
}
function windowSide(z: number, t: number, k: number) {
  const upper = cabin(z, k),
    lower = top(z, 0.891 * k)
  lower.y -= 0.023
  if (lower.y > upper.y) lower.y = upper.y - 0.003
  return upper.lerp(lower, t).add(V(k * 0.026 * Math.sin(t * Math.PI), 0, 0))
}
function panelLine(n: number, fn: (u: number) => Vec) {
  return Array.from({ length: n + 1 }, (_, i) => fn(i / n))
}
function skin(b: Batch, detailed: boolean) {
  const m = detailed ? 1 : 0.52,
    zDiv = Math.round(140 * m)
  b.panel(Math.round(42 * m), zDiv, (u, v) => top(mix(FRONT, BACK, v), u * 2 - 1), 0xffffff)
  for (const k of [-1, 1]) {
    b.panel(zDiv, 14, (u, v) => side(mix(FRONT, BACK, u), v, k), 0xffffff)
    for (const axle of [-AXLE, AXLE]) {
      const lip = (t: number, v: number) => {
        const r = 0.397 + 0.027 * v,
          z = axle + r * Math.cos(Math.PI * t)
        return V(k * (across(z) + 0.011 + 0.006 * v), TYRE + Math.sin(t * Math.PI) * r, z)
      }
      b.panel(44, 2, lip, 0xffffff)
      b.panel(
        44,
        3,
        (u, v) => {
          const p = lip(u, 0)
          p.x -= 0.29 * v * k
          return p
        },
        INK,
        1,
      )
      b.tube(
        panelLine(32, (t) => lip(t, 0)),
        0.007,
        INK,
        1,
      )
      for (const end of [-1, 1]) {
        const z = axle + end * 0.398
        b.rod(
          [k * (across(z) + 0.009), TYRE, z],
          [k * (across(z) - 0.008), 0.144, z + 0.038 * end],
          0.021,
          0xffffff,
          0,
        )
      }
    }
    // Deep rocker, sill insert and the air channel ahead of the rear wheel.
    b.panel(
      16,
      5,
      (u, v) => {
        const z = mix(-0.918, 0.915, u)
        return V(
          k * (0.938 + 0.047 * Math.sin(Math.PI * v) + 0.06 * u * u),
          0.128 + 0.087 * v + 0.14 * v * smooth(0.55, 0.98, u),
          z,
        )
      },
      INK,
      1,
    )
    b.rod([0.962 * k, 0.144, -0.96], [1.012 * k, 0.144, 0.944], 0.029, 0x566572, 3)
    const fin = (z: number, y: number) => sideAt(z, y, k).add(V(0.011 * k, 0, 0))
    b.quad(fin(0.39, 0.248), fin(0.868, 0.225), fin(0.851, 0.606), fin(0.788, 0.55), INK, 1)
    b.tube([fin(0.4, 0.255), fin(0.792, 0.479), fin(0.863, 0.6)], 0.012, 0x3c4851, 3)
    if (detailed) {
      b.tube(
        [
          fin(-0.786, 0.797),
          fin(-0.829, 0.668),
          fin(-0.837, 0.46),
          fin(-0.776, 0.261),
          fin(-0.675, 0.221),
          ...panelLine(10, (t) => fin(mix(-0.68, 0.353, t), 0.223 + 0.069 * t * t)),
          fin(0.53, 0.41),
          fin(0.599, 0.66),
          fin(0.589, 0.811),
        ],
        0.0046,
        INK,
        1,
      )
      b.tube(
        panelLine(16, (t) => fin(mix(0.324, 0.527, t), 0.738 + 0.016 * t)),
        0.017,
        0x24313b,
        1,
      )
      b.tube(
        panelLine(7, (t) => fin(mix(0.346, 0.512, t), 0.744 + 0.016 * t).add(V(k * 0.016, 0, 0))),
        0.009,
        0x939791,
        3,
      )
      b.tube(
        panelLine(48, (t) => top(mix(-2.19, -1.003, t), k * (0.562 + 0.118 * t)).add(V(0, 0.004, 0))),
        0.003,
        INK,
        1,
      )
      for (let j = 0; j < 3; j++) {
        b.tube(
          panelLine(6, (t) => fin(-1.021 + j * 0.061 - 0.074 * t, 0.718 - 0.175 * t)),
          0.016,
          INK,
          1,
        )
      }
      b.tube(
        panelLine(31, (t) => top(mix(1.62, 2.23, t), k * (0.742 - 0.05 * t)).add(V(0, 0.002, 0))),
        0.003,
        INK,
        1,
      )
    }
  }
  b.box(0, 0.165, 0, 1.61, 0.117, 4.21, INK, 1)
  for (const [min, max, style] of [
    [-1.06, -0.303, 2],
    [-0.303, 0.531, 0],
    [0.531, 1.807, 2],
  ]) {
    b.panel(28, 22, (u, v) => cabin(mix(min, max, v), u * 2 - 1), INK, style)
    for (const z of [min, max])
      b.tube(
        panelLine(28, (t) => cabin(z, t * 2 - 1)),
        0.009,
        INK,
        1,
      )
  }
  for (const k of [-1, 1]) {
    b.panel(62, 12, (u, v) => windowSide(mix(-1.06, 1.81, u), v, k), 0xffffff)
    const glass = (u: number, v: number) => {
      const start = mix(-0.301, -0.94, v),
        end = mix(0.574, 1.135, v)
      const z = mix(start, end, u)
      const p = windowSide(z, mix(0.05, 0.912, v), k)
      p.x += 0.013 * k
      p.y += 0.008
      return p
    }
    b.panel(34, 15, glass, INK, 2)
    b.tube(
      panelLine(18, (t) => glass(0, t)),
      0.023,
      INK,
      1,
    )
    b.tube(
      panelLine(18, (t) => glass(1, t)),
      0.019,
      INK,
      1,
    )
    b.tube(
      panelLine(36, (t) => glass(t, 1)),
      0.016,
      INK,
      1,
    )
    b.tube(
      panelLine(36, (t) => glass(t, 0)),
      0.018,
      INK,
      1,
    )
    b.tube(
      panelLine(18, (t) => glass(mix(0.868, 0.731, t), t)),
      0.021,
      INK,
      1,
    )
    b.tube(
      panelLine(38, (t) => cabin(mix(0.519, 1.715, t), k).add(V(0, 0.004, 0))),
      0.032,
      0xffffff,
      0,
      7,
    )
    b.tube(
      panelLine(34, (t) => cabin(mix(-0.984, -0.27, t), k).add(V(0, 0.009, 0))),
      0.023,
      0xffffff,
      0,
      7,
    )
    b.rod([k * 0.831, 0.864, -0.672], [k * 1.017, 0.957, -0.689], 0.039, INK, 1, 6)
    b.panel(
      18,
      8,
      (u, v) =>
        V(
          k * (1.06 + 0.144 * Math.cos(u * TAU) * Math.sin(Math.PI * v)),
          0.981 + 0.067 * Math.cos(Math.PI * v),
          -0.683 + 0.097 * Math.sin(u * TAU) * Math.sin(Math.PI * v),
        ),
      INK,
      1,
    )
    b.rod([k * 0.971, 0.991, -0.731], [k * 1.186, 0.991, -0.693], 0.016, 0xffffff, 0, 6)
  }
  b.rod([0, 1.359, 0.372], [0, 1.447, 0.537], 0.044, INK, 1, 6, 0.009)
  // Ducktail and carbon trailing edge.
  b.panel(
    44,
    8,
    (u, v) => {
      const x = u * 2 - 1
      const p = top(2.102 + 0.166 * v, x * 0.969)
      p.y += 0.012 + 0.061 * v * v + 0.013 * x * x
      p.z += 0.052 * v
      return p
    },
    INK,
    1,
  )
  b.tube(
    panelLine(42, (u) => {
      const p = top(2.268, (u * 2 - 1) * 0.969)
      p.y += 0.073 + 0.013 * (u * 2 - 1) ** 2
      p.z += 0.052
      return p
    }),
    0.018,
    0x152029,
    1,
    6,
  )
  b.panel(
    36,
    3,
    (u, v) => {
      const p = top(BACK, (u * 2 - 1) * 0.97)
      p.z += 0.04 * v
      p.y += 0.087 * v
      return p
    },
    0xffffff,
  )
}

function rear(b: Batch, detailed: boolean) {
  const outline = (u: number, y: number) => {
    const v = clamp((shoulder(BACK) - 0.032 - y) / (shoulder(BACK) - 0.032 - arch(BACK)))
    const w =
      across(BACK) + 0.019 * Math.sin(v * Math.PI) + 0.01 * Math.sin(v * TAU) - 0.062 * smooth(0.65, 0.19, y)
    return V(u * w, y, roundOff(BACK, u))
  }
  const back = (u: number, y: number, offset = 0) => {
    const p = outline(u, y),
      x = Math.abs(u)
    const recessed = smooth(0.51, 0.341, x) * smooth(0.35, 0.44, y) * smooth(0.69, 0.61, y)
    const arch = smooth(0.51, 0.72, x) * smooth(1, 0.86, x)
    const shoulder = mixLine(
      [
        [0.1, -0.069],
        [0.25, -0.044],
        [0.362, 0.008],
        [0.406, 0.043],
        [0.487, 0.033],
        [0.62, 0.015],
        [0.684, 0.017],
        [0.713, -0.009],
        [0.809, -0.019],
        [0.88, 0.007],
        [0.94, 0.009],
        [0.97, 0],
      ],
      y,
    )
    p.z += shoulder * smooth(1, 0.83, x) + 0.038 * arch * smooth(0.91, 0.48, y) - recessed * 0.069 + offset
    return p
  }
  b.panel(
    detailed ? 76 : 42,
    detailed ? 48 : 27,
    (u, v) => {
      const a = u * 2 - 1
      return back(a, mix(0.151, top(BACK, a).y, v))
    },
    0xffffff,
  )
  const line = (x: number) => 0.769 + 0.062 * Math.abs(x) ** 3
  b.panel(
    52,
    7,
    (u, v) => {
      const x = (u * 2 - 1) * 0.981
      return back(x, line(x) + mix(-0.094 - 0.031 * Math.abs(x), 0.071, v), 0.011)
    },
    INK,
    1,
  )
  b.panel(
    44,
    5,
    (u, v) => {
      const x = (u * 2 - 1) * 0.962
      return back(x, line(x) + mix(-0.06, 0.041, v), 0.023)
    },
    0x300303,
    5,
  )
  b.tube(
    panelLine(58, (u) => back((u * 2 - 1) * 0.957, line((u * 2 - 1) * 0.957) + 0.019, 0.034)),
    0.011,
    0xf5090a,
    6,
  )
  b.tube(
    panelLine(26, (u) => V((u * 2 - 1) * 0.327, 1.016 - 0.011 * (u * 2 - 1) ** 2, 1.672)),
    0.009,
    0xb10004,
    6,
  )
  for (const k of [-1, 1]) {
    const led = (x: number, y: number) => back(x * k, line(x) + y, 0.042)
    const band = (a: number, b: number, y: number) => panelLine(25, (t) => led(mix(a, b, t), y))
    b.tube(band(0.489, 0.966, 0.012), 0.023, RED, 6, 7)
    b.tube(band(0.511, 0.921, 0.019), 0.007, 0xff7659, 6)
    b.tube([...band(0.344, 0.843, -0.044), led(0.966, 0.011)], 0.012, RED, 6)
    // The lens follows the actual bumper around the corner. Carry its
    // stand-off from the rear normal to the side normal without cutting in.
    const wrapLamp = (t: number, v: number, emissive: boolean) => {
      const edge = 0.25,
        turn = clamp(t / edge)
      const x = mix(0.948, 1, turn)
      const y = line(x) + mix(-0.094, 0.06, v) * (1 - t) + 0.034 * t
      const p =
        t <= edge
          ? back(x * k, y, (emissive ? 0.044 : 0.016) * (1 - turn))
          : sideAt(mix(BACK, 1.86, (t - edge) / (1 - edge)), y, k)
      p.x += k * (emissive ? 0.023 : 0.011) * turn
      return p
    }
    b.panel(18, 5, (u, v) => wrapLamp(u, v, false), INK, 1)
    b.panel(24, 3, (u, v) => wrapLamp(u, mix(0.56, 0.81, v), true), RED, 6)
    b.tube(band(0.65, 0.902, -0.093), 0.013, 0x897677, 3)
    if (detailed)
      for (let i = 0; i < 21; i++) {
        const x = 0.442 + i * 0.019
        b.tube([led(x, -0.035), led(x + 0.017, 0.012)], 0.0045, 0x920000, 5)
      }
    b.panel(
      12,
      10,
      (u, v) => back(mix(0.625 + 0.18 * v, 0.921 + 0.043 * v, u) * k, 0.278 + v * (0.319 + 0.032 * u), 0.012),
      INK,
      8,
    )
    for (let i = 0; i < 4; i++) {
      const y = 0.321 + 0.053 * i
      b.tube(
        panelLine(11, (t) => back(mix(0.668 + i * 0.03, 0.924 + i * 0.006, t) * k, y + 0.027 * t, 0.024)),
        0.012,
        0x283644,
        1,
      )
    }
    b.tube(
      panelLine(12, (t) => back(k * mix(0.694, 0.923, t), 0.356 + 0.019 * t, 0.04)),
      0.012,
      0x9e0305,
      5,
    )
    b.tube(
      panelLine(22, (t) => back(k * mix(0.07, 0.893, t), 0.66 + 0.033 * t, 0.019)),
      0.004,
      INK,
      1,
    )
    b.tube(
      panelLine(14, (t) => back(k * mix(0.435, 0.651, t), 0.403 - 0.069 * t * t, 0.023)),
      0.008,
      0x22262c,
      1,
    )
    b.rod([k * 0.158, 0.628, 2.283], [k * 0.236, 0.628, 2.283], 0.008, ALLOY, 7)
  }
  b.panel(
    40,
    6,
    (u, v) => {
      const x = (u * 2 - 1) * 0.989
      return back(x, mix(0.121 + 0.009 * Math.abs(x), 0.338 + 0.046 * Math.cos(x * Math.PI), v), 0.027)
    },
    INK,
    1,
  )
  b.panel(
    42,
    6,
    (u, v) => {
      const x = (u * 2 - 1) * 0.67
      return back(x, mix(0.206, 0.372 - 0.102 * x * x, v), 0.043)
    },
    0x11161a,
    8,
  )
  for (let j = -3; j <= 3; j++) {
    b.box(j * 0.126, 0.179, 2.23, 0.019, 0.112, 0.311, INK, 1)
    b.rod([j * 0.126, 0.228, 2.364], [j * 0.126, 0.318, 2.32], 0.012, 0x373f45, 3)
  }
  b.rod([-0.83, 0.148, 2.241], [0, 0.146, 2.36], 0.021, 0x455565, 3)
  b.rod([0.83, 0.148, 2.241], [0, 0.146, 2.36], 0.021, 0x455565, 3)
  b.box(0, 0.522, 2.245, 0.675, 0.191, 0.046, INK, 1)
  b.quad(
    V(-0.318, 0.445, 2.269),
    V(0.318, 0.445, 2.269),
    V(0.318, 0.603, 2.269),
    V(-0.318, 0.603, 2.269),
    INK,
    9,
  )
  b.quad(
    V(-0.177, 0.668, 2.322),
    V(0.177, 0.668, 2.322),
    V(0.177, 0.763, 2.322),
    V(-0.177, 0.763, 2.322),
    INK,
    10,
  )
  for (const k of [-1, 1]) {
    for (let j = 0; j < 2; j++) {
      const x = k * (0.583 + 0.153 * j)
      const pipe = (u: number, v: number) =>
        V(x + Math.cos(u * TAU) * v, 0.238 + Math.sin(u * TAU) * v * 0.92, 2.341 - 0.037 * j)
      b.panel(22, 2, (u, v) => pipe(u, 0.057 + v * 0.014), ALLOY, 3)
      b.panel(22, 3, (u, v) => pipe(u, 0.057 * v).add(V(0, 0, -0.014)), 0x010304, 11)
      b.panel(22, 2, (u, v) => pipe(u, 0.071).add(V(0, 0, -v * 0.14)), 0x4e5860, 3)
    }
  }
}

function front(b: Batch) {
  b.panel(
    42,
    12,
    (u, v) => {
      const a = u * 2 - 1
      return V(a * (across(FRONT) - 0.025 * (1 - v)), mix(0.156, top(FRONT, a).y, v), roundOff(FRONT, a))
    },
    0xffffff,
  )
  b.panel(
    24,
    5,
    (u, v) => {
      const a = u * 2 - 1
      return V(a * (0.685 - 0.224 * v), 0.173 + 0.25 * v, roundOff(FRONT, a * 0.72) - 0.019)
    },
    INK,
    8,
  )
  b.box(0, 0.146, -2.224, 1.678, 0.043, 0.264, INK, 1)
  for (const k of [-1, 1]) {
    b.panel(
      15,
      4,
      (u, v) => {
        const x = k * (0.481 + u * 0.5)
        return V(x * 0.89, 0.48 + 0.127 * u + 0.113 * v, roundOff(FRONT, x) - 0.015)
      },
      INK,
      1,
    )
    b.tube(
      panelLine(21, (u) =>
        V(k * (0.454 + u * 0.433), 0.56 + 0.119 * u, roundOff(FRONT, 0.481 + 0.5 * u) - 0.031),
      ),
      0.017,
      0xffffff,
      7,
    )
    b.rod([k * 0.709, 0.227, -2.224], [k * 0.806, 0.451, -2.184], 0.046, INK, 8)
  }
}

// Only the forward skin can be seen from the driver's eye. Reuse the body
// profiles, paint, rain map, pitch, roll and reflected environment.
function bonnet() {
  const b = new Batch()
  b.panel(54, 46, (u, v) => top(mix(FRONT, -0.82, v), u * 2 - 1), 0xffffff)
  for (const k of [-1, 1]) {
    b.panel(36, 6, (u, v) => side(mix(FRONT, -0.82, u), v, k), 0xffffff)
    b.tube(
      panelLine(48, (t) => top(mix(-2.19, -1.003, t), k * (0.562 + 0.118 * t)).add(V(0, 0.004, 0))),
      0.003,
      INK,
      1,
    )
  }
  return b.build()
}

function wheel(detailed: boolean) {
  const b = new Batch(),
    n = detailed ? 52 : 28
  const ring = (a: number, r: number, x: number) => V(x, Math.cos(a) * r, Math.sin(a) * r)
  const lathe = (profile: number[][], color: number, style: number) => {
    for (let i = 1; i < profile.length; i++) {
      const a = profile[i - 1],
        c = profile[i]
      b.panel(n, 1, (u, v) => ring(u * TAU, mix(a[0], c[0], v), mix(a[1], c[1], v)), color, style)
    }
  }
  lathe(
    [
      [0.245, -0.124],
      [0.3, -0.137],
      [0.342, -0.122],
      [TYRE, -0.089],
      [TYRE, 0.09],
      [0.342, 0.119],
      [0.317, 0.137],
      [0.285, 0.141],
      [0.253, 0.132],
    ],
    0x25282d,
    4,
  )
  lathe(
    [
      [0.263, 0.13],
      [0.267, 0.143],
      [0.248, 0.144],
      [0.242, 0.135],
      [0.245, -0.121],
    ],
    0x66717b,
    3,
  )
  lathe(
    [
      [0, 0.05],
      [0.234, 0.05],
      [0.234, 0.022],
    ],
    0x313440,
    3,
  )
  lathe(
    [
      [0, 0.124],
      [0.045, 0.126],
      [0.066, 0.105],
      [0.079, 0.091],
    ],
    0x636d72,
    3,
  )
  lathe(
    [
      [0.048, 0.126],
      [0.045, 0.137],
      [0.043, 0.138],
      [0.042, 0.128],
    ],
    0xbb9f68,
    3,
  )
  if (detailed) {
    lathe(
      [
        [0.302, 0.14],
        [0.306, 0.143],
        [0.307, 0.14],
      ],
      0x34373a,
      4,
    )
    lathe(
      [
        [0.284, 0.139],
        [0.288, 0.143],
        [0.291, 0.14],
      ],
      0x4f5454,
      4,
    )
    for (let i = 0; i < 24; i++) {
      const t = (i * TAU) / 24
      b.bar(ring(t, 0.174, 0.052), ring(t, 0.2, 0.052), 0.0046, INK, 1)
    }
  }
  for (let j = 0; j < 10; j++) {
    const t = (j * TAU) / 10
    const sided = (k: number, o: number, v: number) =>
      ring(
        t + 0.053 + v * 0.152 + k * 0.06 + o * (0.12 - v * 0.08),
        0.053 + v * 0.199,
        0.117 - 0.031 * Math.sin(v * Math.PI) + 0.017 * v,
      )
    for (const k of [-1, 1]) {
      b.panel(2, 6, (u, v) => sided(k, u - 0.5, v), 0x55606b, 3)
      b.panel(2, 6, (u, v) => sided(k, -0.5, v).add(V(-0.043 * u, 0, 0)), 0x242b31, 1)
      if (detailed)
        b.tube(
          panelLine(6, (v) => sided(k, 0.5, v)),
          0.0027,
          0xadb8bb,
          3,
        )
    }
    if (j % 2 === 0) b.bar(ring(t, 0.056, 0.11), ring(t, 0.056, 0.132), 0.007, INK, 1, 6)
  }
  return b.build()
}

export function coupeModels(common: Common, env: T.Texture) {
  const drops = beads(),
    badges = ['Р 077 ТА', 'В 217 ГА', 'Н 341 РД', 'И 515 ЕЙ'].map(detailing)
  const tiers = [false, true].map((level) => {
    const b = new Batch()
    skin(b, level)
    rear(b, level)
    front(b)
    return { chassis: b.build(), rim: wheel(level) }
  })
  const caliper = new Batch()
  caliper.box(0.081, 0.045, 0.166, 0.04, 0.145, 0.065, 0xec5023, 11)
  const pad = caliper.build(),
    hood = bonnet()
  return (color: number, detail = false, ghost = false, id = 0) => {
    const model = tiers[detail ? 1 : 0]
    const material = paint(common, env, drops, badges[id], color)
    if (ghost) {
      material.transparent = true
      material.depthWrite = false
      material.forceSinglePass = true
      material.uniforms.ghost.value = 1
    }
    const root = new T.Group(),
      body = new T.Mesh(model.chassis, material)
    const wheels: T.Group[] = []
    const nose = new T.Mesh(hood, material)
    nose.visible = false
    if (detail) root.add(nose)
    root.add(body)
    for (const z of [-AXLE, AXLE])
      for (const k of [-1, 1]) {
        const pivot = new T.Group()
        const rim = new T.Mesh(model.rim, material),
          shoe = new T.Mesh(pad, material)
        rim.scale.x = shoe.scale.x = k
        pivot.add(rim, shoe)
        pivot.position.set(k * (z > 0 ? 0.896 : 0.865), TYRE, z)
        root.add(pivot)
        wheels.push(pivot)
      }
    const lamps = new Lights()
    for (const k of [-1, 1]) {
      for (const x of [0.48, 0.565, 0.639, 0.71, 0.78])
        lamps.add(V(x * k, 0.798, 2.347 - 0.092 * x), 0xff0d02, 0.71, 0.58)
      lamps.add(V(0.717 * k, 0.8, 2.335), 0xff0703, 2.37, 0.51)
      lamps.add(V(0.66 * k, 0.654, -2.268), 0xc6e7ff, 2.3, 1.52)
    }
    const glow = lamps.build(common)
    if (!ghost) root.add(glow)
    const update = (p: Pose, c: Car | undefined, lit: boolean, cabin = false) => {
      root.position.set(p.x, elevation(p.s) + 0.003, -p.y)
      const steep = Math.atan(grade(p.s) * Math.cos(p.h - road(p.s).h))
      root.rotation.set(steep, -p.h, 0, 'YXZ')
      body.rotation.set(p.pitch, 0, p.roll)
      body.position.y = 0.005 * Math.sin(p.spin * 0.5)
      body.visible = glow.visible = !cabin
      nose.visible = cabin
      if (cabin) {
        nose.position.copy(body.position)
        nose.rotation.copy(body.rotation)
      }
      wheels.forEach((w, i) => {
        w.visible = !cabin
        w.rotation.y = i < 2 ? -(c?.steerAngle || 0) : 0
        w.children[0].rotation.x = -p.spin
      })
      material.uniforms.brake.value = lit ? 1 : 0
      material.uniforms.ownS.value = p.s
      material.uniforms.indoors.value = roof(wrap(p.s, LENGTH))
      glow.material.uniforms.intensity.value = lit ? 1.8 : 0.83
    }
    return { root, body, glow, material, update }
  }
}

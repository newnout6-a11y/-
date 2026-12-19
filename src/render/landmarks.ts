import * as T from 'three'
import { TAU } from '../math'
import { BRIDGE, ENTRY, EXIT, HAIRPIN } from '../simulation/track'
import { at, Batch, V, type Vec } from './geometry'
import { Lights } from './glow'
import { hasQuay } from './quay'
import { dockPosition, hangar } from './hangar'
import type { Common } from './atmosphere'

const iron = 0x303f49,
  steel = 0x8799a4,
  ochre = 0xf07c35,
  rust = 0xa05734,
  ink = 0x141e28

function tug(common: Common, material: T.Material) {
  const b = new Batch(),
    lights = new Lights()
  for (const k of [-1, 1]) {
    b.panel(
      32,
      4,
      (u, v) =>
        V(
          k * (2.41 + 0.325 * v) * (1 - Math.abs(2 * u - 1) ** 4) ** 0.43,
          2.44 * v - 0.75 + u ** 6 * 0.49,
          8 - 16 * u,
        ),
      k < 0 ? 0x25535f : 0x8e3d2f,
    )
    for (let j = 0; j < 7; j++) {
      b.rod([k * 2.49, 1.66, -5.88 + j * 1.91], [k * 2.49, 2.52, -5.88 + j * 1.91], 0.04, steel)
      b.rod([k * 2.49, 2.52, -5.88 + j * 1.91], [k * 2.49, 2.52, -3.97 + j * 1.91], 0.035, steel)
      b.rod([k * 2.48, 0.974, -5.63 + j * 1.93], [k * 2.798, 0.974, -5.63 + j * 1.93], 0.465, ink, 0, 14)
    }
    b.box(k * 1.784, 4.537, 0, 0.265, 0.133, 4.32, k < 0 ? 0xd84e42 : 0x98ffbd, 1)
    b.box(k * 1.94, 6.585, 0.287, 0.213, 0.189, 0.234, k < 0 ? 0xe9504f : 0x45cd85, 1)
    lights.add(V(k * 1.993, 6.622, 0.287), k < 0 ? 0xff4422 : 0x49ffae, 5.76, 1.94)
    for (let j = -1; j < 2; j++) b.box(k * 1.913, 5.846, 0.224 + 1.201 * j, 0.104, 1.068, 1.065, 0xffd795, 1)
    b.rod([k * 0.772, 1.55, 4.42], [k * 0.772, 5.1, 4.89], 0.443, iron, 0, 12)
    b.rod([k * 0.772, 4.2, 4.78], [k * 0.772, 4.56, 4.83], 0.452, ochre, 0, 12)
    b.box(k * 1.529, 6.654, -1.97, 0.44, 0.265, 0.433, 0xdff6ff, 1)
    lights.add(V(k * 1.529, 6.654, -2.24), 0xffc587, 8.33, 2.05)
    // Churning wake behind the stern, broken up by the same wave field as the harbour.
    b.panel(
      34,
      4,
      (u, v) =>
        V(k * (1.46 + u * 9 + v * (0.61 + u * 2.68)), -0.075 + 0.06 * Math.cos(u * 59 + v * 5), -3 + u * 34),
      0xb9d8df,
      9,
    )
  }
  b.box(0, 1.65, 0, 4.791, 0.214, 13.15, iron)
  b.box(0, 3.185, 0.221, 3.521, 2.951, 4.96, ochre)
  b.box(0, 5.626, 0.23, 3.802, 1.643, 3.901, white)
  b.box(0, 6.497, 0.23, 4.263, 0.152, 4.341, iron)
  for (let k = -1; k <= 1; k++) b.box(k * 1.158, 5.865, -1.755, 0.987, 1.087, 0.126, 0xffbe74, 1)
  b.rod([0, 6.478, 0.342], [0, 9.469, 0.342], 0.108, iron, 0, 8)
  b.box(0, 8.264, 0.342, 2.264, 0.111, 0.126, steel)
  b.box(0, 9.561, 0.342, 0.313, 0.217, 0.297, 0xff6923, 8)
  lights.add(V(0, 9.672, 0.342), 0xff5728, 7.11, 1.752, 1)
  const group = new T.Group(),
    glows = lights.build(common)
  group.add(b.mesh(material), glows)
  return { group, glows }
}
const white = 0xdfe7de
function pier(b: Batch, light: Lights) {
  for (let j = 0; j < 17; j++) {
    const s = -15 + 17.25 * j
    b.local(s, -10.81)
    b.box(0, -0.387, 0, 4.241, 0.891, 17.256, 0x708088, 2)
    b.box(-1.977, -0.822, 0, 0.294, 1.81, 17.255, 0x3b4750, 2)
    b.box(-1.947, 0.095, 0, 0.27, 0.091, 17.24, j % 3 === 1 ? white : ochre, 6)
    b.box(-1.201, 0.167, 0, 1.012, 0.225, 0.851, iron)
    for (const k of [-1, 1]) {
      b.rod([-1.2, 0.179, k * 0.256], [-1.2, 0.893, k * 0.29], 0.158, 0xa36136, 0, 9)
      b.rod([-1.2, 0.833, k * 0.29], [-1.2, 0.938, k * 0.29], 0.234, ochre, 0, 10)
    }
    if (j % 3 !== 0)
      for (let i = 0; i < 8; i++) {
        const a = i / 8
        const path = (t: number) => V(-12.05, 0.801 - 0.453 * Math.sin(Math.PI * t), -s - 17.25 * t)
        b.bar(path(a), path(a + 0.125), 0.059, 0x8f7453, 0, 6)
      }
    if (j % 3 === 0) {
      b.box(-1.61, 1.32, 3.862, 0.19, 2.667, 0.19, iron)
      b.box(-1.61, 2.622, 3.862, 0.347, 0.376, 0.347, 0x7ec7ff, 1)
      light.add(b.point(-1.61, 2.69, 3.862), 0x93e4ff, 6.17, 1.181)
    }
    for (const z of [-6.311, 2.4]) {
      b.rod([-2.139, -4.937, z], [-2.139, 0.121, z], 0.29, iron, 0, 9)
      for (let i = 0; i < 3; i++) b.box(-2.1, -1.057 - i * 1.391, z, 0.25, 0.313, 0.663, steel)
    }
  }
}
function span(b: Batch, light: Lights) {
  const unit = (BRIDGE.end - BRIDGE.start) / 4
  for (let j = 0; j < 4; j++) {
    const s = BRIDGE.start + unit * j
    for (const k of [-1, 1]) {
      const anchor = (f: number) => at(s + unit * f, k * 10.85, 22.26 - 13.46 * Math.sin(Math.PI * f))
      for (let i = 0; i < 28; i++) {
        b.bar(anchor(i / 28), anchor((i + 1) / 28), 0.108, 0x587684, 0, 6)
        if (i % 2 === 0) b.bar(at(s + (unit * i) / 28, k * 10.19, 0.26), anchor(i / 28), 0.051, steel)
      }
      b.local(s, k * 10.86)
      b.box(0, 10.76, 0, 0.789, 23.798, 1.81, 0x627582)
      b.box(0, 21.652, 0, 1.299, 0.717, 2.531, ochre)
      b.box(0, 22.842, 0, 0.426, 0.377, 0.426, 0xff5321, 8)
      light.add(b.point(0, 22.902, 0), 0xff581e, 7.1, 1.22, 1)
      for (let i = 0; i < 10; i++) {
        b.local(s + (unit * i) / 10, k * 9.472)
        b.box(0, 2.132, 0, 0.445, 1.452, 1.152, i % 3 ? 0x5d6770 : rust)
        b.box(-k * 0.241, 1.964, 0, 0.061, 0.27, 0.962, i % 2 === 0 ? 0xe79b51 : 0x97bdc5, 6)
        for (let m = 0; m < 3; m++) b.box(-k * 0.226, 2.483, -0.341 + m * 0.319, 0.072, 0.103, 0.116, steel)
        if (i % 2) {
          b.box(0, 4.33, 0, 0.71, 0.133, 0.54, iron)
          b.box(-k * 0.243, 4.232, 0, 0.31, 0.092, 0.47, 0x68aaf7, 1)
          light.add(b.point(-k * 0.446, 4.206, 0), 0x5aafff, 6.667, 0.816)
        }
      }
    }
  }
  // A distant, inhabited bank remains visible between spans.
  for (let j = 0; j < 29; j++) {
    const x = -104 + j * 22,
      z = -725 - 23 * Math.sin(j * 2.01),
      h = 6 + (j % 7) * 3.12
    b.frame(V(x, 0, z))
    b.box(0, h * 0.5 - 2, 0, 13 + (j % 3) * 3, h + 8, 12 + (j % 4) * 5, 0x646f73, 3)
    b.box(0, h + 1.98, 0, 11, 0.13, 11, j % 3 ? 0xff9744 : 0x93d1ff, 1)
    if (j % 3 === 0) light.add(b.point(0, h + 2, 6.3), 0xefa357, 7, 0.663)
  }
}
function ventilation(b: Batch, light: Lights) {
  for (const k of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const s = ENTRY + 15 + i * 39
      b.local(s, k * 1.262)
      const z = 1.322
      for (let f = 0; f < 2; f++) {
        const y = 6.584
        b.rod([0, y, -2.32], [0, y, z], 0.588, iron, 0, 16)
        b.rod([0, y, z - 0.059], [0, y, z + 0.117], 0.621, steel, 0, 20)
        b.rod([0, y, z + 0.109], [0, y, z + 0.123], 0.555, ink, 0, 20)
        for (let j = 0; j < 14; j++) {
          const a = (j * TAU) / 14
          const tip = (u: number, r: number) => b.point(Math.cos(u) * r, y + Math.sin(u) * r, z + 0.136)
          b.quad(tip(a, 0.081), tip(a + 0.165, 0.091), tip(a + 0.358, 0.541), tip(a + 0.209, 0.536), 0x6a7172)
        }
        b.box(0, 7.327, 0.342, 0.274, 0.473, 0.378, iron)
        b.box(0, 6.578, z + 0.148, 0.21, 0.21, 0.12, 0xffbd70, 1)
        if (f === 0) b.local(s, 7.48 * k)
      }
      b.local(s + 9, 8.699 * k)
      b.box(-k * 0.071, 2.811, 0, 0.21, 2.91, 2.486, ink)
      b.box(-k * 0.199, 2.49, 0.08, 0.099, 1.72, 1.568, 0x764732, 5)
      b.box(-k * 0.249, 3.925, 0, 0.153, 0.096, 2.331, 0x8debbf, 1)
      b.box(-k * 0.258, 2.509, 0, 0.146, 0.521, 0.817, 0x9e351e)
      b.box(-k * 0.334, 2.497, 0, 0.036, 0.327, 0.089, white, 1)
      b.box(-k * 0.34, 2.497, 0, 0.037, 0.089, 0.327, white, 1)
      light.add(b.point(-k * 0.322, 3.91, 0), 0x7bfbbc, 2.36, 0.73)
    }
    for (let i = 0; i < 48; i++) {
      const s = ENTRY + (i * (EXIT - ENTRY)) / 48,
        e = ENTRY + ((i + 1) * (EXIT - ENTRY)) / 48
      b.quad(
        at(s, 7.928 * k, 0.011),
        at(e, 7.928 * k, 0.011),
        at(e, 8.19 * k, 0.011),
        at(s, 8.19 * k, 0.011),
        ink,
      )
      b.bar(at(s, 8.56 * k, 1.191), at(e, 8.56 * k, 1.191), 0.059, rust, 0, 6)
      for (let j = 0; j < 6; j++) {
        const a = s + (j * (e - s)) / 6
        b.bar(at(a, k * 7.951, 0.013), at(a, k * 8.17, 0.013), 0.029, steel)
      }
    }
  }
}

// Red-and-ivory harbour control tower above the 180 degree turn.
function beacon(b: Batch, light: Lights) {
  b.frame(V(508, 0, -81))
  b.box(0, -2.342, 0, 19.3, 5.06, 19.3, 0x394959, 2)
  b.rod([0, 0.16, 0], [0, 2.407, 0], 6.847, 0x718692, 2, 20, 5.352)
  for (let i = 0; i < 5; i++) {
    const y = 2.337 + i * 4.51,
      r = 5.4 - i * 0.561
    b.rod([0, y, 0], [0, y + 4.52, 0], r, i % 2 ? 0xb93622 : 0xe0d8bb, 0, 28, r - 0.56)
  }
  b.rod([0, 24.818, 0], [0, 25.373, 0], 5.255, iron, 0, 32)
  b.rod([0, 25.373, 0], [0, 28.175, 0], 3.151, 0xf7b356, 1, 32)
  b.rod([0, 28.174, 0], [0, 29.718, 0], 4.312, 0xc04832, 0, 32, 0.491)
  b.rod([0, 29.357, 0], [0, 33.73, 0], 0.15, steel, 0, 9)
  b.box(0, 33.798, 0, 0.39, 0.33, 0.39, 0xff4623, 8)
  light.add(b.point(0, 33.94, 0), 0xee3624, 6.7, 1.41, 1)
  for (let i = 0; i < 26; i++) {
    const a = (i * TAU) / 26,
      d = ((i + 1) * TAU) / 26
    const p = (v: number, r: number, h: number) => b.point(r * Math.sin(v), h, r * Math.cos(v))
    b.bar(p(a, 4.801, 25.217), p(a, 4.801, 26.466), 0.052, iron)
    b.bar(p(a, 4.801, 26.466), p(d, 4.801, 26.466), 0.051, steel)
    b.bar(p(a, 3.145, 25.273), p(a, 3.145, 28.183), 0.121, iron)
    if (i % 3 === 0) {
      light.add(p(a, 3.301, 26.86), 0xff9432, 13.124, 1.08)
      b.bar(p(a, 6.095, 0.211), p(a, 6.095, 0.695), 0.323, 0xffa657, 1, 6)
    }
  }
  // Shipyard swing crane carrying a lit block at the outside apex.
  b.local(HAIRPIN + 60, -18)
  for (const k of [-1, 1])
    for (const z of [-4, 4]) {
      b.rod([k * 4, 0, z], [k * 2, 19, z * 0.68], 0.391, 0xb16035)
      b.rod([k * 4, 0, z], [k * 2, 19, -z * 0.68], 0.213, rust)
    }
  b.box(0, 18.67, 0, 6.77, 1.797, 7.237, ochre)
  b.rod([-7.51, 19.63, 0], [19.242, 22.017, 0], 0.611, ochre)
  b.rod([0, 19.636, 0], [0, 28.55, 0], 0.462, rust)
  b.rod([0, 28.476, 0], [19.243, 22.161, 0], 0.091, iron)
  b.rod([0, 28.476, 0], [-7.81, 19.587, 0], 0.11, iron)
  b.box(0, 28.812, 0, 0.479, 0.49, 0.63, 0xff3418, 8)
  for (const z of [-0.437, 0.437]) b.rod([7.6, 20.96, z], [7.6, 13.23, z], 0.067, iron)
  b.box(7.6, 13, 0, 1.189, 0.74, 2.576, ochre)
  b.box(7.6, 12.614, 0, 1.243, 0.127, 2.414, 0xe9c984, 1)
  light.add(b.point(7.6, 12.4, 0), 0xff8733, 6.7, 1.48)
}

export function landmarks(common: Common, material: T.Material) {
  const root = new T.Group(),
    pieces: { mesh: T.Mesh; radius: number }[] = []
  const lights = new Lights()
  function add(fn: (b: Batch, light: Lights) => void, radius: number) {
    const b = new Batch()
    fn(b, lights)
    const mesh = b.mesh(material)
    pieces.push({ mesh, radius })
    root.add(mesh)
  }
  add(pier, 218)
  if (!hasQuay()) {
    add(span, 348)
    add(ventilation, 231)
    add(beacon, 430)
  }
  const boat = tug(common, material),
    shed = hangar(common)
  const { origin, yaw } = dockPosition()
  shed.group.position.copy(origin)
  shed.group.rotation.y = yaw
  const glows = lights.build(common)
  root.add(boat.group, shed.group, glows)
  return {
    root,
    glows: [boat.glows, shed.glows, glows],
    update(camera: Vec, quality: number) {
      const time = common.uTime.value
      const z = -145 + 96 * Math.sin(time * 0.028 + 1.2)
      boat.group.position.set(-26 + 1.67 * Math.cos(time * 0.101), -4.533 + 0.096 * Math.sin(time * 1.17), z)
      boat.group.rotation.set(
        0.026 * Math.sin(time * 0.642),
        Math.PI * (0.5 + 0.5 * Math.tanh(8 * Math.cos(time * 0.028 + 1.2))),
        0.03 * Math.sin(time * 1.139),
      )
      boat.group.visible = boat.group.position.distanceTo(camera) < 310
      shed.group.visible = origin.distanceTo(camera) < 395
      if (shed.group.visible) shed.update(time)
      for (const { mesh, radius } of pieces) {
        const ball = mesh.geometry.boundingSphere!
        mesh.visible = ball.center.distanceTo(camera) < radius + ball.radius - (2 - quality) * 19
      }
    },
  }
}

import * as T from 'three'
import { randomStream, TAU } from '../math'
import { BENDS, BRIDGE, ENTRY, EXIT, HALF, HAIRPIN, LENGTH, road } from '../simulation/track'
import { at, Batch, texture, V, type Vec } from './geometry'
import { frequency, portMaterial, type Common } from './atmosphere'
import { landmarks } from './landmarks'
import { dockCourse } from './start'
import { Lights } from './glow'
import { hasQuay, quayStructures, type CraneBerth } from './quay'

const steel = 0x263945,
  orange = 0xf88734,
  bulb = 0xffd297

function artwork() {
  return texture(1024, 1024, (c) => {
    for (let i = 0; i < 8; i++) {
      c.save()
      c.translate(0, i * 128)
      if (i === 0 || i === 4 || i === 6) {
        c.fillStyle = '#131c21'
        c.fillRect(0, 0, 1024, 128)
        c.fillStyle = '#ffd44e'
        c.fillRect(5, 5, 128, 118)
        c.fillStyle = '#141d21'
        c.font = '900 82px Arial, sans-serif'
        c.textAlign = 'center'
        if (i === 4) {
          // Tunnel pictogram; the portal cheek plates already carry its number.
          c.beginPath()
          c.moveTo(25, 106)
          c.lineTo(25, 61)
          c.arc(69, 61, 44, Math.PI, 2 * Math.PI)
          c.lineTo(113, 106)
          c.lineTo(94, 106)
          c.lineTo(94, 62)
          c.arc(69, 62, 25, 0, Math.PI, true)
          c.lineTo(44, 106)
          c.fill()
          c.fillRect(66, 66, 6, 13)
          c.fillRect(65, 87, 8, 19)
        } else c.fillText(i === 0 ? '01' : '03', 69, 94, 99)
        c.fillStyle = '#eeeade'
        c.font = 'bold 86px Arial, sans-serif'
        c.fillText(i === 0 ? 'NORTH QUAY' : i === 4 ? 'CHANNEL LINK' : 'PIER 07', 497, 95, 642)
        c.fillRect(838, 25, 3, 78)
        c.textAlign = 'left'
        c.fillStyle = '#92a6a8'
        c.font = 'bold 23px Arial, sans-serif'
        c.fillText(i === 0 ? 'CIRCUIT' : i === 4 ? 'TUNNEL' : 'EAST', 862, 51, 141)
        c.font = 'bold 40px Arial, sans-serif'
        c.fillStyle = '#e9e7d8'
        c.fillText(i === 0 ? '2.73 KM' : i === 4 ? '202 M' : 'ZONE', 862, 95, 141)
      } else {
        c.fillStyle = i === 5 ? '#e99f4c' : '#efece2'
        c.fillRect(0, 0, 1024, 128)
        c.scale(5.73, 1)
        c.textAlign = 'center'
        c.fillStyle = '#19232a'
        c.font = '900 109px Arial, sans-serif'
        c.fillText(['', '150', '100', '50', '', '30', '', '07'][i], 89, 103, 162)
        c.strokeStyle = '#162936'
        c.lineWidth = 5
        c.strokeRect(3, 4, 172, 120)
      }
      c.restore()
    }
  })
}

function sign(b: Batch, x: number, y: number, z: number, w: number, h: number, id: number) {
  b.box(x, y, z - 0.09, w + 0.06, h + 0.07, 0.15, 0x19242b)
  b.quad(
    b.point(x - w / 2, y - h / 2, z),
    b.point(x + w / 2, y - h / 2, z),
    b.point(x + w / 2, y + h / 2, z),
    b.point(x - w / 2, y + h / 2, z),
    0xffffff,
    id ? 11 + id : 7,
  )
}

function boundary(b: Batch, s: number, end: number) {
  const n = Math.ceil((end - s) / 4)
  b.frame()
  for (let j = 0; j < n; j++) {
    const a = s + ((end - s) * j) / n,
      z = s + ((end - s) * (j + 1)) / n
    const bridge = a > BRIDGE.start && a < BRIDGE.end
    for (const side of [-1, 1]) {
      const x = HALF * side
      const band = (y1: number, y2: number, u: number, v: number, color: number, type = 0) =>
        b.quad(
          at(a, x + u * side, y1),
          at(z, x + u * side, y1),
          at(z, x + v * side, y2),
          at(a, x + v * side, y2),
          color,
          type,
        )
      band(-0.17, 0.24, 0, 0.015, 0x28333e, 2)
      // Exterior wall and pier foundations under the roadway, visible from
      // the opposite bank of the hairpin and in the gaps between the docks.
      band(-0.16, 0.89, 0.66, 0.66, 0x3b4c58, 2)
      band(-0.49, -0.16, 0.52, 0.66, 0x22313c)
      if (!bridge) {
        band(-7, -0.49, 0.52, 0.52, 0x3d505b, 2)
        if (j % 3 === 0) b.bar(at(a, x + side * 0.67, -0.4), at(a, x + side * 0.67, -6), 0.29, 0x253442)
      }
      band(0.24, 0.65, 0.015, 0.19, 0x8898a1, 2)
      band(0.65, 0.88, 0.19, 0.19, 0x88919a, 2)
      band(0.88, 0.89, 0.19, 0.65, 0x8497aa)
      band(0.72, 0.79, 0.185, 0.185, Math.floor(a / 12) % 2 ? 0xe4e5d6 : 0xe6bb4b, 6)
      if (a > ENTRY - 4 && a < EXIT + 4) continue
      const h = bridge ? 1.4 : 1.16
      band(h - 0.11, h, 0.36, 0.36, 0x414f5b)
      band(h, h, 0.32, 0.53, 0x647380)
      b.bar(at(a, x + 0.4 * side, 0.85), at(a, x + 0.4 * side, h), 0.069, steel)
      if (j % 2 === 0) {
        b.bar(
          at(a, x + 0.16 * side, 0.68),
          at(a, x + 0.16 * side, 0.84),
          0.033,
          side === 1 ? 0xff7a47 : 0xffe5ad,
          1,
        )
      }
    }
  }
}

function lamp(b: Batch, lights: Lights, s: number, dir: number) {
  b.local(s, 8.89 * dir)
  const pole = 0x445360
  b.rod([0, 0.1, 0], [0, 9.6, 0], 0.131, pole, 0, 7, 0.066)
  b.rod([0, 9.5, 0], [-dir * 0.55, 10.11, 0], 0.07, pole)
  b.rod([-dir * 0.55, 10.11, 0], [-dir * 3.55, 10.35, 0], 0.064, pole)
  b.rod([0, 0.4, 0], [0, 1.83, 0], 0.22, 0x45505a, 0, 7, 0.17)
  b.box(-dir * 3.46, 10.31, 0, 1.25, 0.18, 0.44, 0x25282b)
  b.box(-dir * 3.46, 10.21, 0, 1.08, 0.064, 0.35, bulb, 1)
  lights.add(b.point(-dir * 3.46, 10.13, 0), 0xff832a, 15, 1.7)
  lights.add(b.point(-dir * 3.46, 10.13, 0), 0xffc968, 3.7, 1.45)
  b.box(0, 2.35, 0, 0.28, 0.57, 0.24, 0xe5aa4e)
}

// Repeating through-truss. The two main arches are linked with overhead bracing.
function bridge(b: Batch, lights: Lights, s: number, end: number) {
  for (let j = 0; j < 10; j++) {
    const a = s + ((end - s) * j) / 10,
      z = s + ((end - s) * (j + 1)) / 10
    const h = 11.3 + Math.sin((j * Math.PI) / 10) * 7.4,
      h2 = 11.3 + Math.sin(((j + 1) * Math.PI) / 10) * 7.4
    for (const side of [-1, 1]) {
      const d = side * 9.65
      const p = at(a, d, h),
        q = at(z, d, h2)
      b.bar(p, q, 0.49, 0x3d5764)
      b.bar(at(a, d, -0.35), at(z, d, -0.35), 0.59, steel)
      b.bar(at(a, d, -0.5), p, 0.38, 0x354d61)
      b.bar(at(a, d, j % 2 === 0 ? 0.2 : h), at(z, d, j % 2 === 0 ? h2 : 0.2), 0.22, 0x536b76)
      b.bar(at(a, d, 2.4), at(z, d, 2.4), 0.115, 0x516673)
      b.bar(at(a, d, 1.8), at(z, d, 1.8), 0.072, steel)
      if (j % 2 === 0) {
        b.bar(at(a, d, -0.3), at(a, d, -14), 1.1, 0x455763)
        b.bar(at(a, d * 0.955, 1.1), at(a, d * 0.955, h - 0.5), 0.055, 0x7fdadd, 1)
      }
    }
    b.bar(at(a, -9.65, h), at(a, 9.65, h), 0.26, 0x415466)
    b.bar(at(a, -9.65, h), at(z, 9.65, h2), 0.102, 0x3b495b)
    b.bar(at(a, 9.65, h), at(z, -9.65, h2), 0.102, 0x3b495b)
    if (j % 2 === 0) {
      b.bar(at(a, -2, h - 0.26), at(a, 2, h - 0.26), 0.135, 0xc8ecff, 1)
      lights.add(at(a, 0, h - 0.46), 0x70c9ff, 11, 0.63)
    }
  }
}

function tunnel(b: Batch, lights: Lights) {
  const a = ENTRY,
    z = EXIT
  b.local(a)
  b.box(0, 9.7, -0.68, 36, 4, 1.8, 0x4a555c, 2)
  // Portal embedded in a service deck. Ribbed precast wings lead the
  // retaining wall down to the flared mouth, clear of the racing surface.
  b.box(0, 11.72, -11.3, 46, 0.58, 23, 0x2b3c48)
  b.box(0, 8.2, -12.3, 45, 0.46, 21, 0x303840)
  b.box(0, 10.55, -11.1, 45, 2.1, 21, 0x46505a, 2)
  b.box(0, 9.52, 0.29, 12.6, 2.56, 0.62, 0x1a2834)
  b.box(0, 10.86, 0.79, 13.12, 0.24, 1.88, 0x26384b)
  for (let i = -10; i <= 10; i++) {
    b.box(i * 2, 12.48, -0.17, 0.078, 1.03, 0.074, steel)
    if (i !== 0 && Math.abs(i) >= 4) {
      b.box(i * 2, 9.61, 0.37, 0.14, 3.65, 0.52, 0x35434c)
    }
  }
  for (const y of [12.28, 12.95]) b.box(0, y, -0.16, 40.2, 0.086, 0.08, steel)
  for (let i = -2; i <= 2; i++) {
    b.box(i * 2.47, 10.68, 1.25, 1.67, 0.07, 0.17, 0xffdfb2, 1)
    lights.add(b.point(i * 2.47, 10.56, 1.31), 0xffbc7d, 3.81, 0.72)
  }
  sign(b, 0, 9.31, 0.66, 10, 1.25, 4)
  for (const side of [-1, 1]) {
    b.box(side * 47, 1.35, -12.85, 59, 20, 24, 0x425360, 2)
    b.box(side * 47, 11.54, -12.54, 60, 0.69, 25, steel)
    b.box(side * 14, 10.21, -9, 3.3, 5.3, 6, steel)
    b.box(side * 18.4, 13.48, -0.17, 0.24, 3.23, 0.24, steel)
    b.box(side * 18.4, 15.16, -0.17, 0.39, 0.38, 0.39, 0xff3c1e, 8)
    lights.add(b.point(side * 18.4, 15.3, -0.2), 0xff391e, 7, 2.11, 1)
    for (let j = 0; j < 10; j++) {
      const x = side * (19 + j * 4.24)
      b.box(x, 3.42, -0.64, 0.41, 15.8, 1.23, 0x2b4358)
      b.box(x, 10.64, 0.13, 2.64, 0.25, 0.15, 0x82b4c5, 1)
      if (j % 3 === 0) lights.add(b.point(x, 10.64, 0.24), 0x91ceee, 8, 0.88)
    }
    b.box(side * 13, 3.25, -0.6, 8.5, 9.1, 2, 0x4a555c, 2)
    b.box(side * 13, 0.48, -0.4, 8.5, 10.88, 1, 0x303e49, 2)
    b.box(side * 13.75, 5.02, 0.53, 5.64, 3.55, 0.36, 0x18252f)
    for (let i = 0; i < 9; i++) b.box(side * 13.75, 3.48 + 0.39 * i, 0.79, 5.55, 0.16, 0.62, 0x556874)
    b.box(side * 9.7, 3.77, 0.63, 1.25, 8.35, 1.38, 0x283645)
    for (let i = 0; i < 7; i++)
      b.rod([side * 9.14, 1.2 + i * 0.87, 1.41], [side * 10.26, 1.59 + i * 0.87, 1.41], 0.184, 0xe6a349, 6)
    b.box(side * 8.6, 3.99, 0.52, 0.19, 7.8, 0.05, orange, 1)
    b.box(side * 6, 7.32, 0.2, 1.68, 0.48, 0.26, steel)
    for (let k = 0; k < 2; k++) b.box(side * (5.56 + k * 0.87), 7.32, 0.37, 0.63, 0.23, 0.12, 0x76ffae, 1)
  }
  b.box(0, 7.9, 0.52, 17.25, 0.19, 0.05, 0xff8626, 1)
  b.local(z)
  b.box(0, 9.3, 0.47, 35, 3, 1.6, steel, 2)
  for (const side of [-1, 1]) {
    b.box(side * 13, 3.55, 0.26, 8.4, 8.9, 1.8, steel, 2)
    b.box(side * 9.14, 3.78, -0.7, 0.75, 8.16, 0.63, 0x344252)
    b.box(side * 8.67, 3.52, -0.85, 0.105, 7.05, 0.18, 0xffaf38, 1)
  }
  b.frame()
  for (let i = 0; i < 40; i++) {
    const s = a + ((z - a) * i) / 40,
      e = a + ((z - a) * (i + 1)) / 40
    const band = (x: number, y: number, x2: number, y2: number, color: number, style = 5) =>
      b.quad(at(s, x, y), at(e, x, y), at(e, x2, y2), at(s, x2, y2), color, style)
    band(-6.41, 7.68, 6.41, 7.68, 0x352e29)
    for (const side of [-1, 1]) {
      const x = side * 8.79
      band(x, -0.2, x, 5.4, 0x9c9994)
      band(x, 5.4, side * 6.4, 7.7, 0x5e5b55)
      band(x * 0.997, 1.52, x * 0.997, 2.1, 0xaf5120)
      band(x * 0.995, 2.14, x * 0.995, 2.21, 0xffaa38, 1)
      band(x * 0.995, 4.19, x * 0.995, 4.96, 0x43403b)
      const edge = side * 5.29
      band(edge - 0.33, 7.54, edge + 0.33, 7.54, 0x291c16)
      b.bar(at(s, side * 2.66, 7.45), at(e, side * 2.66, 7.45), 0.141, 0x271f19)
      if (i % 2 === 0) {
        b.bar(at(s, side * 6.67, 7.09), at(s, side * 8.27, 5.55), 0.185, 0xffac42, 1)
        b.bar(at(s + 0.25, edge, 7.41), at(e - 0.3, edge, 7.41), 0.184, 0xffce63, 1)
        b.bar(at(s, side * 8.59, 1), at(s, side * 8.59, 5.26), 0.09, 0x38292a)
        lights.add(at(s, edge, 7.13), 0xff7818, 12, 1.32)
        lights.add(at(s, 7.7 * side, 6.06), 0xff550a, 9, 1.05)
      }
      if (i % 10 === 3) {
        b.local(s, side * 8.48)
        b.box(0, 2.18, 0, 0.18, 2.8, 1.62, 0x172b30)
        b.box(0, 3.66, 0, 0.26, 0.21, 1.66, 0x87ffcc, 1)
        b.box(-side * 0.137, 2.17, 0, 0.14, 1.97, 1.01, 0x395359)
        b.box(-side * 0.23, 2.45, 0.19, 0.056, 0.41, 0.45, 0x8bb0a4)
        b.box(-side * 0.21, 1.76, -0.29, 0.102, 0.096, 0.34, 0xf8b155, 6)
        lights.add(b.point(-side * 0.26, 3.68, 0), 0x6affcf, 3.5, 0.46)
        b.frame()
      }
    }
  }
}

export function brakingBoards(b: Batch, bend: (typeof BENDS)[number]) {
  const outside = -Math.sign(bend.k)
  const hairpin = bend.start === HAIRPIN
  // At the tunnel exit either A-pillar can occlude the outside marker.
  // Pair the boards here, keeping the posts on the concrete barriers.
  for (const distance of hairpin ? [150, 100, 50] : [100, 50]) {
    const s = bend.start - distance
    if (road(s).k !== 0 && distance > 50) continue
    for (const side of hairpin ? [-1, 1] : [outside]) {
      b.local(s, (HALF + 0.36) * side)
      b.box(0, 1.51, -0.112, 0.106, 1.32, 0.106, steel)
      sign(b, 0, 2.34, 0, hairpin ? 2.24 : 1.87, hairpin ? 1.51 : 1.26, 4 - distance / 50)
    }
  }
}

function chevrons(b: Batch, lights: Lights) {
  for (const bend of BENDS) {
    const side = -Math.sign(bend.k)
    const hairpin = bend.start === HAIRPIN
    brakingBoards(b, bend)
    const last = hairpin ? bend.end + 66 : bend.end
    for (let s = bend.start + 4; s < last; s += hairpin ? 12 : 20) {
      b.frame(at(s, 8.98 * side), road(s).h + side * 0.87)
      for (const x of [-1.52, 1.52]) b.box(x, 1.49, -0.07, 0.09, 1.81, 0.09, steel)
      const col = hairpin ? 0xffd44e : 0xeedb91
      b.box(0, 2.55, -0.08, 4.56, 1.65, 0.16, steel)
      b.quad(
        b.point(-2.18, 1.79, 0.016),
        b.point(2.18, 1.79, 0.016),
        b.point(2.18, 3.3, 0.016),
        b.point(-2.18, 3.3, 0.016),
        col,
        side < 0 ? 11 : 10,
      )
      if (hairpin) lights.add(b.point(0, 2.64, 0.2), 0xff5c19, 5, 0.31)
    }
  }
}

function startBridge(b: Batch, lights: Lights) {
  b.local(19)
  if (hasQuay()) {
    sign(b, 0, 7.72, 1.44, 13.6, 1.7, 0)
    for (const side of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        lights.add(b.point(side * (4.75 + j * 1.025), 6.32, .72), 0xffcf8e, 5.1, .54)
      }
    }
    return
  }
  for (const side of [-1, 1]) {
    b.box(side * 8.99, 4, 0, 0.62, 8.4, 1.36, steel)
    b.box(side * 8.63, 3.77, 0.73, 0.15, 7.45, 0.12, 0xf7c64e, 1)
    for (let i = 0; i < 5; i++) {
      const x = side * (3.7 + i * 1.04)
      b.box(x, 6.7, 0.32, 0.55, 0.064, 0.72, 0xffe3b5, 1)
      lights.add(b.point(x, 6.61, 0.61), 0xff9c4d, 5, 0.49)
    }
  }
  b.box(0, 7.76, 0, 19.25, 1.83, 1.4, 0x344553)
  sign(b, 0, 7.76, 0.76, 13.6, 1.7, 0)
  for (let i = 0; i < 13; i++) {
    b.rod([-9 + i * 1.5, 8.74, -0.21], [-8.25 + i * 1.5, 9.35, -0.21], 0.07, steel)
    b.rod([-8.25 + i * 1.5, 9.35, -0.21], [-7.5 + i * 1.5, 8.74, -0.21], 0.07, steel)
  }
  b.box(0.72, 9.33, -0.23, 19.6, 0.119, 0.32, steel)
}

// Service gantry and mint work lights distinguish the return straight from
// the sodium-lit quay. Only the distance boards are white in the braking zone.
function dockGate(b: Batch, lights: Lights, s: number) {
  b.local(s)
  for (const side of [-1, 1]) {
    for (const z of [-1.4, 1.4]) b.box(side * 10.23, 3.75, z, 0.52, 8.85, 0.54, steel)
    for (let i = 0; i < 4; i++) {
      const z = i % 2 === 0 ? -1.4 : 1.4
      b.rod([10.23 * side, 2 * i, z], [10.23 * side, 2 * i + 2, -z], 0.18, 0x46627a)
    }
    b.box(side * 10.23, 7.73, 0, 1.73, 2.42, 3.7, 0x475c69)
    b.box(side * 10.23, 8.14, 1.886, 1.68, 0.4, 0.16, 0x95f8e1, 1)
    lights.add(b.point(side * 10.23, 8.14, 2.08), 0x64dcd7, 9, 0.86)
    for (let j = 0; j < 3; j++) {
      const x = side * (2.74 + 2.67 * j)
      b.box(x, 6.63, -0.8, 1.96, 0.17, 1.08, 0xaeede4, 1)
      lights.add(b.point(x, 6.53, -0.6), 0x8affed, 9, 0.85)
    }
  }
  for (const z of [-1.48, 1.48]) {
    for (const y of [6.91, 8.68]) b.box(0, y, z, 21.8, 0.32, 0.42, 0x4d6573)
    for (let i = 0; i < 12; i++) {
      const y = i % 2 === 0 ? 6.91 : 8.68
      b.rod([-10.26 + 1.71 * i, y, z], [-8.55 + 1.71 * i, 15.59 - y, z], 0.15, 0x627982)
    }
  }
  sign(b, 0, 7.83, 1.82, 12.73, 1.58, 6)
}

// A moored feeder ship. The long curved bow, raised wheelhouse and stacks
// remain legible in the fog even when only their silhouettes are visible.
function freighter(b: Batch, lights: Lights, x: number, z: number, h: number) {
  b.frame(V(x, 0, z), h)
  const point = (u: number, y: number, side: number) => {
    const flared = Math.max(0, 1 - Math.pow(u, 6)) ** 0.57
    return b.point(side * (10.9 + y * 0.14) * flared, y + 2.44 * u ** 6, 57 - u * 122)
  }
  for (const side of [-1, 1]) {
    for (const [y1, y2, color] of [
      [-8, -3.01, 0x98332a],
      [-3.01, 3.9, 0x1d384b],
      [3.9, 4.2, 0xadbac3],
    ]) {
      b.panel(24, 2, (u, v) => point(u, y1 + (y2 - y1) * v, side), color)
    }
    for (let i = 0; i < 16; i++) {
      const pos = i / 17
      const lamp = point(pos, 3.61, side)
      const end = point(pos + 0.04, 3.61, side)
      const n = V(side * Math.cos(h), 0, side * Math.sin(h))
      b.bar(lamp.addScaledVector(n, 0.061), end.addScaledVector(n, 0.061), 0.074, 0xffce81, 1)
      if (i % 2 === 0) lights.add(lamp.clone().addScaledVector(n, 0.159), 0xffaf68, 5.6, 0.638)
      const low = point(pos, 1.163, side)
      b.bar(low.clone().addScaledVector(n, 0.082), low.clone().addScaledVector(n, 0.133), 0.265, steel, 0, 11)
      b.bar(
        low.clone().addScaledVector(n, 0.13),
        low.clone().addScaledVector(n, 0.155),
        0.169,
        i % 4 ? 0xf4b566 : 0x162d3c,
        i % 4 ? 1 : 0,
        10,
      )
    }
    for (let j = 0; j < 22; j++) {
      const u = j / 22
      b.bar(point(u, 4.18, side), point(u, 5.02, side), 0.067, steel)
      b.bar(point(u, 5.02, side), point(u + 1 / 22, 5.02, side), 0.059, steel)
    }
    b.box(side * 8.7, 10.39, 38, 1.83, 12.82, 14.1, 0x93a3a9, 2)
    b.box(side * 12.04, 17.65, 38, 1.23, 1.4, 5.18, 0x8e9ca6)
    b.box(side * 12.04, 18.41, 38, 0.31, 0.37, 0.41, side < 0 ? 0xff5234 : 0x46e8b8, 1)
    lights.add(b.point(side * 12.04, 18.41, 37.7), side < 0 ? 0xff372b : 0x74ffba, 6, 1.4)
    for (let j = 0; j < 6; j++) {
      b.box(
        side * 9.69,
        12.63,
        33.2 + j * 1.96,
        0.25,
        0.66,
        1.13,
        j % 3 === 0 ? 0xffc587 : 0x233444,
        j % 3 === 0 ? 1 : 0,
      )
    }
  }
  b.panel(24, 2, (u, v) => point(u, 4.12, 2 * v - 1), 0x2a485a)
  b.box(0, -0.53, 56.95, 20.65, 9.1, 0.19, 0x214456)
  b.box(0, 10.27, 39, 17, 13.2, 16, 0x99a8b0, 2)
  b.box(0, 17.88, 34, 23.5, 2.27, 9.1, 0x203441)
  b.box(0, 19.16, 34, 24, 0.63, 9.6, 0x9faeaf)
  for (let j = 0; j < 14; j++) {
    b.box(-10.33 + 1.58 * j, 17.96, 29.36, 1.32, 1.48, 0.17, j % 4 === 1 ? 0x5c828a : 0xffbc72, 1)
  }
  b.box(0, 19.8, 43, 7, 8.4, 6.1, 0xb35133)
  b.box(0, 24.51, 43, 7.2, 1.86, 6.24, 0x243444)
  b.rod([0, 19.15, 32], [0, 30.5, 32], 0.38, steel, 0, 7, 0.15)
  for (const y of [23, 26.5, 29]) b.box(0, y, 32, 35 - y, 0.16, 0.3, steel)
  b.box(0, 30.67, 32, 0.39, 0.41, 0.44, 0xff2820, 8)
  lights.add(b.point(0, 30.78, 32), 0xff211a, 9, 1.72, 1)
  const colors = [0xb05335, 0x316371, 0x50647b, 0x75453a, 0x31587d, 0x975638]
  const rand = randomStream(4023)
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 6; j++) {
      const n = 1 + Math.floor(rand() * 3)
      for (let k = 0; k < n; k++) {
        b.box(
          (j - 2.5) * 2.7,
          5.56 + k * 2.72,
          22 - i * 12.4,
          2.58,
          2.65,
          12.25,
          colors[Math.floor(rand() * colors.length)],
          4,
        )
      }
    }
}

// Ship-to-shore crane with four splayed legs, service cabin, triangular boom,
// bridle cables, a hanging spreader and aviation beacons.
function crane(b: Batch, lights: Lights, base: Vec, h: number, k: number) {
  b.frame(base, h)
  b.box(0, -1.18, 0, 27 * k, 3.06, 17 * k, 0x233340, 2)
  b.box(0, 0.29, 0, 27.3 * k, 0.35, 17.3 * k, 0x556573)
  for (const side of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      b.box(i * 5.58 * k, -0.69, side * 8.55 * k, 0.8, 2.35, 0.52, 0x162433)
    }
    b.box(12.28 * k * side, 0.72, 0, 0.21, 0.74, 0.21, 0xe3b583, 1)
    lights.add(b.point(12.28 * k * side, 1.1, 0), 0xffac4d, 5.6, 0.67)
  }
  const iron = 0x374859,
    paint = 0x995239
  const girder = (x: number, y: number, z: number, a: number, c: number, d: number, r: number, t = iron) =>
    b.rod([x * k, y * k, z * k], [a * k, c * k, d * k], r * k, t)
  const box = (x: number, y: number, z: number, w: number, q: number, d: number, t: number, style = 0) =>
    b.box(x * k, y * k, z * k, w * k, q * k, d * k, t, style)
  for (const z of [-5, 5]) {
    for (const dir of [-1, 1]) {
      girder(dir * 10, 0, z, dir * 5, 22, z, 0.97, paint)
      girder(dir * 8, 8, z, -dir * 5, 21, z, 0.26)
      box(dir * 10, 0.7, z, 5.5, 2.1, 2.6, iron)
      girder(dir * 5, 23, z, -1, 39, z, 0.47, paint)
    }
    girder(-10, 6, z, 10, 6, z, 0.48)
    girder(-19, 22, z, 41, 22, z, 0.64, paint)
    girder(-19, 24, z, 41, 24, z, 0.36)
    for (let i = 0; i < 20; i++)
      girder(-19 + i * 3, 22 + (i % 2) * 2, z, -16 + i * 3, 24 - (i % 2) * 2, z, 0.145, paint)
    for (const reach of [-18, 15, 30, 41]) girder(-1, 39, z, reach, 24, z, 0.091)
    girder(-1, 39, z, -1, 39, -z, 0.3)
    girder(4, 22, z, 4, 22, -z, 0.5)
    box(-1, 39.67, z, 0.43, 0.67, 0.43, 0xff1d07, 8)
    lights.add(b.point(-k, 39.8 * k, z * k), 0xff3118, 8 * k, 1.9, 1)
    box(41, 24.3, z, 0.4, 0.52, 0.4, 0xff380d, 8)
    lights.add(b.point(41 * k, 24.3 * k, z * k), 0xff3017, 6 * k, 1.53, 1)
    for (let i = 0; i < 6; i++) box(-16 + i * 10, 21.35, z, 1, 0.19, 0.31, 0xffac54, 1)
  }
  box(-13, 25, 0, 9, 5, 10, iron, 4)
  box(9, 20.1, 0, 4, 3.5, 7, paint)
  box(9, 20, 0, 4.18, 1.65, 7.15, 0xffb85c, 1)
  box(25, 22, 0, 4, 1, 11, iron)
  for (const x of [23.8, 26.2]) for (const z of [-2, 2]) girder(x, 22, z, x, 11, z, 0.064)
  box(25, 11, 0, 5, 0.71, 5, 0xbf7227)
  lights.add(b.point(9 * k, 20 * k, 4 * k), 0xff9f35, 13 * k, 1.1)
}

function tanks(b: Batch, lights: Lights, x: number, z: number, size: number) {
  b.frame(V(x, 0, z))
  const r = size * 0.51
  b.rod([0, -2, 0], [0, size, 0], r, 0x89969e, 2, 26)
  b.rod([0, size, 0], [0, size + 1, 0], r, 0x58636a, 0, 26, 0.1)
  for (let j = 0; j < 4; j++) {
    const y = size - (j * size) / 4
    b.rod([0, y - 0.25, 0], [0, y, 0], r + 0.15, j === 1 ? 0xb44817 : 0x566570, 0, 26)
  }
  b.box(0, size + 1.28, 0, 0.45, 0.75, 0.45, 0xff3722, 8)
  lights.add(b.point(0, size + 1.28, 0), 0xff4823, 8, 1.65, 1)
}

const cranes: CraneBerth[] = [
  [[-123, -104], -0.51, 1.03],
  [[-62, -137], -0.65, 1.22],
  [[-45, -265], -0.08, 1.32],
  [[-144, -4], -2.45, 0.91],
  [[-60, 90], 1.83, 1.65],
  [[5, -403], -0.47, 1.06],
  [[339, -497], 0.46, 1.18],
  [[510, -563], 0.75, 1.38],
  [[610, -260], 1.12, 1.22],
  [[640, -53], -0.72, 1.89],
  [[565, 71], 3.04, 1.31],
  [[383, -35], 0.37, 1.5],
  [[380, -152], 0.81, 1],
  [[205, -66], 2.54, 1.19],
  [[83, 236], -0.52, 1.44],
]

export function harbour(common: Common) {
  const group = new T.Group(),
    lights = new Lights(),
    material = portMaterial(common, artwork())
  const rand = randomStream(514),
    b = new Batch()
  const chunks: T.Mesh[] = []
  function add(batch: Batch) {
    const mesh = batch.mesh(material)
    group.add(mesh)
    chunks.push(mesh)
  }
  for (let i = 0; i < 24; i++) {
    const b = new Batch(),
      s = (LENGTH * i) / 24,
      e = (LENGTH * (i + 1)) / 24
    boundary(b, s, e)
    for (let j = 0; j < 4; j++) {
      const d = s + frequency * j
      if ((d > ENTRY - 4 && d < EXIT + 5) || d < 12 || (d > BRIDGE.start && d < BRIDGE.end)) continue
      lamp(b, lights, d, j % 2 === 0 ? 1 : -1)
    }
    if (i === 0) startBridge(b, lights)
    add(b)
  }
  const engineered = quayStructures(common, lights, material, cranes)
  if (engineered) {
    group.add(engineered.group)
    const portal = new Batch().local(ENTRY)
    sign(portal, 0, 11.17, 0.844, 13.69, 1.73, 4)
    add(portal)
  } else {
    for (let i = 0; i < 4; i++) {
      const frame = new Batch(),
        span = (BRIDGE.end - BRIDGE.start) / 4
      bridge(frame, lights, BRIDGE.start + span * i, BRIDGE.start + span * (i + 1))
      add(frame)
    }
    const inside = new Batch()
    tunnel(inside, lights)
    add(inside)
  }
  const gate = new Batch()
  dockGate(gate, lights, 2078)
  add(gate)
  for (const [x, z, h] of [
    [226, 21, 0.08],
    [163, -571, 1.21],
  ]) {
    const ship = new Batch()
    freighter(ship, lights, x, z, h)
    add(ship)
  }
  chevrons(b, lights)
  b.frame()
  // Water sits below the elevated roadway and outside the concrete quay.
  b.box(240, -4.95, -209, 1800, 0.2, 1800, 0x183345, 9)
  b.box(86, -2.7, -109, 149, 4.5, 569, 0x2a3440, 2)
  b.box(86, -0.76, -109, 148, 0.5, 568, 0x485767, 2)
  for (const side of [-1, 1]) {
    b.box(247 + side * 252, -3.7, 208, 260, 5.1, 26, steel, 2)
  }
  b.box(370, -5.4, 73, 271, 7.5, 201, 0x364148, 2)
  b.box(659, -5, -218, 187, 8.5, 504, 0x37404c, 2)
  b.box(189, -5.75, -434, 412, 8.5, 102, 0x313a45, 2)
  // The pier at the inside of turn five gives the two banks a common scale.
  b.box(506, -3.45, -189, 31, 4.95, 152, 0x37464f, 2)
  b.box(506, -0.91, -189, 31.5, 0.32, 152.4, 0x52606c)
  for (let j = 0; j < 7; j++) {
    for (const side of [-1, 1]) {
      const x = 506 + side * 15.14,
        z = -119 - 22 * j
      b.box(x, -0.38, z, 0.32, 0.85, 0.32, 0x323941)
      b.box(x, 0.1, z, 0.34, 0.31, 0.34, 0xffab52, 1)
      lights.add(V(x, 0.17, z), 0xff9743, 5.4, 0.92)
      b.box(x + side * 0.75, -2.66, z, 0.75, 3.86, 1.17, 0x202831)
    }
  }
  add(b)

  if (!engineered) {
    for (const [[x, z], h, k] of cranes) {
      const block = new Batch()
      crane(block, lights, V(x, -3, z), h, k)
      add(block)
    }
  }
  const tankBatch = new Batch()
  for (let i = 0; i < 5; i++) {
    tanks(tankBatch, lights, 586 + rand() * 9, -188 + i * 38, 14 + 8 * rand())
    if (i < 4) tanks(tankBatch, lights, 309 + rand() * 15, 118 - i * 37, 15 + 9 * rand())
  }
  add(tankBatch)

  const paint = [0x674744, 0x9b4d38, 0x315563, 0x5b7277, 0x8b774f, 0x243b53, 0xa56432, 0x304951]
  for (const [x, z, h, n] of [
    [24, -301, 0, 13],
    [26, -83, 0.135, 7],
    [50, -298, 0, 25],
    [568, -252, 0, 13],
    [448, -163, 0, 13],
    [294, 204, Math.PI / 2, 22],
    [401, -15, 0, 10],
    [183, 89, 0, 18],
  ]) {
    const block = new Batch().frame(V(x, 0, z), h)
    for (let j = 0; j < n; j++) {
      const layers = 1 + Math.floor(rand() * 3.8)
      if (rand() < 0.17) continue
      for (let k = 0; k < layers; k++) {
        const y = 1.15 + 2.69 * k,
          z = j * 12.52,
          color = paint[Math.floor(rand() * paint.length)]
        block.box(0, y, z, 2.61, 2.62, 12.21, color, 4)
        for (const side of [-1, 1]) {
          block.box(1.32 * side, y + 1.22, z, 0.075, 0.11, 12.21, steel)
          block.box(1.32 * side, y, z + 5.92, 0.081, 2.62, 0.11, steel)
          block.box(side * 0.52, y, z + 6.124, 0.065, 2.52, 0.07, 0x859195)
        }
      }
    }
    add(block)
  }
  for (const [x, z, h] of [
    [67, -56, 0],
    [116, -175, 0],
    [125, 43, 1.57],
    [621, -367, 0],
    [359, -312, 1.57],
    [253, -351, 0],
    [379, 111, 0],
    [76, -262, 0],
    [455, 136, 1.57],
    [199, 221, 1.57],
    [90, 241, 1.57],
  ]) {
    const block = new Batch().frame(V(x, 0, z), h)
    const height = 12 + rand() * 8
    block.box(0, height * 0.5 - 1, 0, 48, height + 1, 75, paint[Math.floor(rand() * paint.length)], 4)
    block.box(0, height - 0.52, 0, 49, 0.88, 76, 0x263644)
    for (let j = 0; j < 4; j++) {
      const z = -27 + 18 * j
      block.box(6, height + 1.211, z, 7.62, 2.43, 4.715, 0x293948)
      for (let k = 0; k < 5; k++)
        block.box(2.153, height + 0.382 + 0.376 * k, z, 0.291, 0.125, 4.443, 0x7a8180)
    }
    for (let i = 0; i < 8; i++) {
      const z = i * 9 - 32
      block.box(-24, 4.42, z, 0.46, 9.5, 7, 0x303c47, 4)
      block.box(-24, 10.2, z, 0.5, 0.43, 7.1, 0xffd389, 1)
      block.box(-24, height - 1.48, z, 0.45, 0.22, 9, 0xb26439)
      if (i === 2 || i === 5) sign(block, -21.44, 4.391, z + 3.471, 4.05, 3.41, 7)
      lights.add(block.point(-24.5, 10.1, z), 0xffaf4c, 9, 0.94)
    }
    add(block)
  }
  for (let sector = 0; sector < 12; sector++) {
    const city = new Batch()
    for (let j = 0; j < 24; j++) {
      const phi = ((sector + rand()) * TAU) / 12,
        r = 1 + rand() * 0.43
      const x = 257 + Math.cos(phi) * r * 503,
        z = -216 + Math.sin(phi) * r * 577
      const h = 11 + rand() ** 2 * (x < 0 ? 34 : 68)
      city.box(x, h / 2 - 5, z, 10 + rand() * 38, h, 15 + rand() * 21, 0x344151, 3)
      if (j % 3 === 0) {
        city.box(x, h, z, 0.61, 16, 0.61, steel)
        city.box(x, h + 8, z, 0.81, 1, 0.81, 0xff3924, 8)
        lights.add(V(x, h + 8, z), 0xff3216, 12, 1.7, 1)
      }
    }
    add(city)
  }
  const fence = new Batch()
  for (const [start, end] of [
    [-79, 282],
    [1850, 2279],
  ]) {
    const n = Math.ceil((end - start) / 9)
    for (let i = 0; i <= n; i++) {
      const s = start + ((end - start) * i) / n
      fence.local(s, 9.35)
      fence.box(0, 2.31, 0, 0.16, 3.75, 0.16, steel)
      if (i < n)
        for (let j = 0; j < 5; j++) {
          const y = 1.68 + j * 0.57
          fence.bar(at(s, 9.35, y), at(s + (end - start) / n, 9.35, y), 0.032, steel)
        }
      if (i % 4 === 0) {
        fence.box(0, 4.12, 0, 0.32, 0.23, 0.37, bulb, 1)
        lights.add(fence.point(0, 4.3, 0), 0xff963c, 6, 1)
      }
    }
  }
  add(fence)
  const glows = lights.build(common),
    features = landmarks(common, material)
  const sprint = dockCourse(material)
  sprint.visible = false
  group.add(glows, features.root, sprint)
  return {
    group,
    sprint,
    glows,
    lightSize(h: number) {
      glows.material.uniforms.viewportH.value = h
      for (const g of features.glows) g.material.uniforms.viewportH.value = h
    },
    cull(camera: Vec, quality = 2) {
      engineered?.cull(camera, quality)
      features.update(camera, quality)
      for (const chunk of chunks) {
        const ball = chunk.geometry.boundingSphere!
        chunk.visible = ball.center.distanceTo(camera) - ball.radius < 346 + quality * 31
      }
    },
  }
}

import * as T from 'three'
import { mix, TAU } from '../math'
import type { Car } from '../physics/vehicle'
import type { CarId } from '../physics/cars'
import { Batch, V, texture, type Vec } from './geometry'
import { attrs, shared, vertex, type Common } from './atmosphere'

export const WHEEL_X = -0.376
export const STEERING_RATIO = 13.6
export const steeringRotation = (rack: number) => -rack * STEERING_RATIO
export const pillarPoint = (k: number, t: number) =>
  V(
    k * (0.794 - 0.157 * t - 0.035 * Math.sin(t * Math.PI)),
    0.818 + 0.452 * t + 0.018 * Math.sin(t * Math.PI),
    -0.864 + 0.746 * t,
  )

const graphite = 0x252b30,
  shadow = 0x0b1014,
  leather = 0x34383d,
  metal = 0x8b939a,
  stitch = 0xac6242
const ink = 0x131a20
const line = (n: number, path: (u: number) => Vec) => Array.from({ length: n + 1 }, (_, i) => path(i / n))
const signedPower = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p

// Upholstery uses a continuous rounded superellipse, including the end caps.
function pad(
  b: Batch,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
  style = 0,
  power = 0.32,
  steps = 22,
  lean = 0,
) {
  b.panel(
    steps,
    12,
    (u, v) => {
      const a = TAU * u,
        lat = (v - 0.5) * Math.PI
      const dy = signedPower(Math.sin(lat), power)
      const r = signedPower(Math.cos(lat), power)
      return V(
        x + w * 0.5 * r * signedPower(Math.cos(a), power),
        y + h * 0.5 * dy,
        z + lean * dy + d * 0.5 * r * signedPower(Math.sin(a), power),
      )
    },
    color,
    style,
  )
}
function cockpitShell(b: Batch, detail: boolean, hatch: boolean) {
  const height = hatch ? 0.105 : 0
  b.box(0, 0.25, 0.19, 1.492, 0.12, 2.52, shadow)
  for (const k of [-1, 1]) {
    const x = k * 0.376
    pad(b, x, 0.42, 0.302, 0.56, 0.152, 0.681, graphite)
    pad(b, x, 0.737, 0.674, 0.533, 0.648, 0.178, leather, 0, 0.47, 24, 0.118)
    pad(b, x, 1.093, 0.793, 0.305, 0.233, 0.172, 0x4d5258, 0, 0.47, 24, 0.018)
    for (const side of [-1, 1]) {
      pad(b, x + side * 0.23, 0.733, 0.585, 0.103, 0.54, 0.174, ink, 0, 0.54, 20, 0.114)
      pad(b, x + side * 0.223, 0.487, 0.305, 0.101, 0.122, 0.52, ink)
      b.rod([x + side * 0.068, 0.96, 0.752], [x + side * 0.068, 1.09, 0.793], 0.012, metal, 1, 8)
      b.rod([x + side * 0.167, 0.533, 0.518], [x + side * 0.167, 0.99, 0.697], 0.004, stitch, 0, 5)
    }
    for (let n = 0; n < 8; n++)
      b.rod(
        [x - 0.129, 0.594 + n * 0.044, 0.518 + n * 0.016],
        [x + 0.129, 0.594 + n * 0.044, 0.518 + n * 0.016],
        0.006,
        ink,
      )
    const sill = (u: number, dy: number, dz: number) =>
      V(k * (0.77 + 0.036 * Math.sin(u * Math.PI)), 0.808 + dy + 0.045 * u * u, -0.95 + 1.96 * u + dz)
    const edge = (u: number, dy: number) => sill(u, dy, 0)
    b.panel(
      26,
      8,
      (u, v) => edge(u, -0.498 * v).add(V(k * 0.045 * Math.sin(v * Math.PI * 2), 0, 0)),
      graphite,
    )
    b.tube(
      line(28, (u) => edge(u, 0)),
      0.033,
      leather,
      0,
      8,
    )
    b.tube(
      line(28, (u) => edge(u, 0.033)),
      0.008,
      shadow,
      0,
    )
    b.tube(
      line(28, (u) => edge(u, -0.071).add(V(-k * 0.026, 0, 0))),
      0.009,
      metal,
      1,
    )
    b.tube(
      line(28, (u) => edge(u, -0.085).add(V(-k * 0.021, 0, 0))),
      0.0031,
      0xff7736,
      2,
    )
    pad(b, k * 0.737, 0.654, -0.044, 0.076, 0.079, 0.631, ink)
    b.rod([k * 0.705, 0.659, -0.075], [k * 0.689, 0.674, -0.254], 0.018, metal, 1, 8)
    b.tube(
      line(26, (u) => pillarPoint(k, u)),
      0.045,
      graphite,
      0,
      10,
    )
    b.tube(
      line(26, (u) => pillarPoint(k, u).add(V(-k * 0.036, 0.008, -0.012))),
      0.015,
      shadow,
      0,
      7,
    )
    b.tube(
      line(26, (u) => pillarPoint(k, u).add(V(k * 0.038, -0.019, 0.013))),
      0.016,
      ink,
      0,
      8,
    )
    b.rod([k * 0.609, 1.258, -0.076], [k * 0.571, 1.222 + height, 0.815], 0.047, ink, 0, 8)
    b.rod([k * 0.571, 1.222 + height, 0.815], [k * 0.779, 0.804, 0.928], 0.055, graphite, 0, 8)
  }
  b.panel(
    32,
    8,
    (u, v) => {
      const x = 2 * u - 1
      return V(x * 0.623, 1.342 - 0.064 * x * x + 0.009 * v + height * v, -0.034 + v * 0.81)
    },
    ink,
  )
  b.tube(
    line(26, (u) => V(0.609 * (2 * u - 1), 1.322 - 0.048 * (2 * u - 1) ** 2, -0.035)),
    0.027,
    graphite,
    0,
    10,
  )

  // Swept dashboard. The top runs right up to the cowl and the base of both pillars.
  const dash = (u: number, v: number) => {
    const x = u * 2 - 1
    const depth = v - 0.5
    return V(
      0.82 * x,
      0.829 +
        0.02 * x * x +
        0.008 * Math.cos(depth * Math.PI) +
        0.012 * Math.sin(x * 4) -
        0.092 * v * Math.exp(-(((x + 0.46) / 0.293) ** 4)),
      -1.099 + 0.691 * v + 0.042 * x * x + 0.055 * Math.cos(x * 3) * v,
    )
  }
  b.panel(64, 24, dash, graphite)
  b.panel(52, 9, (u, v) => dash(u, 1).add(V(0, -0.395 * v, 0.012 * Math.sin(v * TAU))), 0x20272e)
  b.tube(
    line(51, (u) => dash(u, 1)),
    0.023,
    leather,
    0,
    10,
  )
  b.tube(
    line(51, (u) => dash(u, 1).add(V(0, -0.034, 0.012))),
    0.004,
    stitch,
  )
  b.tube(
    line(51, (u) => dash(u, 1).add(V(0, -0.127, 0.022))),
    0.012,
    metal,
    1,
    8,
  )
  b.tube(
    line(43, (u) => dash(u, 0)),
    0.028,
    shadow,
  )
  b.tube(
    line(43, (u) => dash(u, 0.025).add(V(0, 0.012, 0))),
    0.006,
    0x454f57,
    1,
  )
  pad(b, 0, 0.499, -0.089, 0.301, 0.371, 1.022, ink)
  pad(b, 0, 0.688, -0.276, 0.267, 0.114, 0.426, graphite, 0, 0.29)
  if (!detail) return
  for (const k of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      b.tube(
        line(24, (u) => dash(0.5 + k * (0.044 + u * 0.326), 0.194 + j * 0.013).add(V(0, 0.002, 0))),
        0.0035,
        shadow,
      )
    }
  }
  for (let i = 0; i < 107; i++) {
    const a = i / 107
    b.bar(dash(a, 0.91).add(V(0, 0.003, 0)), dash(a + 0.005, 0.91).add(V(0, 0.003, 0)), 0.0011, stitch)
  }
  // Recessed vents and turbine vanes.
  for (const [x, y, z, w, h] of [
    [-0.683, 0.743, -0.345, 0.131, 0.078],
    [0.385, 0.768, -0.349, 0.592, 0.054],
    [-0.062, 0.762, -0.325, 0.151, 0.071],
  ]) {
    pad(b, x, y, z, w + 0.015, h + 0.012, 0.066, metal, 1)
    pad(b, x, y, z + 0.009, w, h, 0.062, shadow)
    for (let j = -2; j <= 2; j++) {
      b.box(x, y + j * h * 0.15, z + 0.043, w * 0.93, 0.0045, 0.017, leather, 1)
    }
    b.box(x, y, z + 0.055, 0.006, h * 0.81, 0.017, ink)
    b.box(x, y, z + 0.068, 0.028, 0.013, 0.014, metal, 1)
  }
  for (let j = 0; j < 11; j++) {
    b.box(0.135 + 0.042 * j, 0.683, -0.34, 0.033, 0.024, 0.025, ink)
    b.box(0.135 + 0.042 * j, 0.685, -0.326, 0.018, 0.002, 0.002, j === 4 ? 0xff451c : 0x89a5b4, 2)
  }
  // Cluster with an overhanging curved visor.
  const arch = (u: number, v: number) => {
    const a = Math.PI * (u - 0.5)
    return V(
      WHEEL_X + (0.23 - 0.018 * v) * Math.sin(a),
      0.814 + (0.219 - 0.047 * v) * Math.cos(a) ** 0.36,
      -0.511 - v * 0.351 + 0.026 * Math.sin(a) ** 2,
    )
  }
  b.panel(46, 13, arch, ink)
  b.tube(
    line(46, (u) => arch(u, 0)),
    0.009,
    graphite,
    0,
    9,
  )
  b.tube(
    line(46, (u) => arch(u, 0.075).add(V(0, 0.002, 0))),
    0.0015,
    stitch,
  )
  b.panel(
    44,
    5,
    (u, v) =>
      arch(u, 0)
        .lerp(arch(u, 0).setY(0.817), v)
        .add(V(0, 0, -0.104)),
    ink,
  )
  b.bar(V(-0.575, 0.844, -0.568), V(-0.189, 0.844, -0.568), 0.005, metal, 1, 6)
  pad(b, WHEEL_X, 0.812, -0.611, 0.418, 0.078, 0.176, graphite, 0, 0.32, 30)
  b.tube(
    line(75, (u) => arch(u, 0.028).add(V(0, 0.004, 0))),
    0.002,
    0x674634,
    0,
    5,
  )
  for (const k of [-1, 1]) {
    b.bar(V(WHEEL_X + 0.206 * k, 0.863, -0.581), V(WHEEL_X + 0.206 * k, 0.774, -0.443), 0.013, ink, 0, 10)
  }
  b.box(0.265, 0.777, -0.306, 0.072, 0.003, 0.004, 0x87a5a9, 2)
  b.tube(
    line(23, (u) => V(0.07 + 0.563 * u, 0.723 - 0.004 * Math.cos(TAU * u), -0.306 - 0.058 * u)),
    0.003,
    0xc97946,
    2,
  )

  for (let i = 0; i < 28; i++) {
    const x = 0.162 + i * 0.013
    b.rod([x, 0.85, -0.829], [x + 0.009, 0.848, -0.699], 0.0024, shadow)
  }
  for (let i = 0; i < 46; i++) {
    const a = (TAU * i) / 46
    const p = (t: number) => V(0.449 + 0.042 * Math.cos(a + t), 0.84, -0.612 + 0.042 * Math.sin(a + t))
    b.bar(p(0), p(0.097), 0.002, metal, 1)
  }

  pad(b, WHEEL_X, 0.908, -0.652, 0.41, 0.183, 0.136, shadow)
  pad(b, WHEEL_X, 0.646, -0.304, 0.155, 0.119, 0.263, ink)
  b.rod([WHEEL_X, 0.64, -0.431], [WHEEL_X, 0.721, -0.179], 0.05, shadow, 0, 22, 0.049)
  for (const k of [-1, 1]) {
    b.rod([WHEEL_X, 0.694, -0.254], [WHEEL_X + k * 0.218, 0.759, -0.274], 0.011, shadow, 0, 10, 0.016)
    b.rod([WHEEL_X + k * 0.171, 0.745, -0.273], [WHEEL_X + k * 0.216, 0.759, -0.274], 0.018, leather, 0, 16)
    for (const x of [0.17, 0.184, 0.188, 0.206])
      b.rod(
        [WHEEL_X + k * x, 0.748, -0.274],
        [WHEEL_X + k * (x + 0.003), 0.748, -0.274],
        0.0187,
        metal,
        1,
        13,
      )
    pad(b, WHEEL_X + k * 0.109, 0.696, -0.257, 0.031, 0.108, 0.022, metal, 1)
  }
  // The arm descends behind the mirror. A straight strut from the roof cuts
  // through the reflection, especially from the high, rearward seat position.
  const elbow: [number, number, number] = [-0.085, 1.332, -0.316]
  b.rod([-0.162, 1.344 + height, -0.04], elbow, 0.009, ink, 0, 12)
  b.rod(elbow, [-0.072, 1.277, -0.329], 0.009, ink, 0, 12, 0.012)
  pad(b, ...elbow, 0.025, 0.025, 0.025, graphite, 0, 0.91, 14)
  pad(b, -0.072, 1.264, -0.323, 0.072, 0.052, 0.054, ink)
  pad(b, -0.072, 1.264, -0.3, 0.31, 0.096, 0.038, shadow, 0, 0.24, 36)
  pad(b, -0.072, 1.264, -0.282, 0.296, 0.084, 0.011, 0x57636a, 1, 0.21, 36)
  b.box(0.009, 1.224, -0.275, 0.009, 0.002, 0.002, 0x7ae8be, 2)
}
function steeringMesh(b: Batch, detail: boolean, hatch: boolean) {
  const ring = (u: number, v: number) => {
    const a = u * TAU,
      c = Math.cos(a),
      s = Math.sin(a)
    const grip = Math.exp(-(((Math.abs(c) - 0.2) / 0.27) ** 2))
    const r = 0.185 + (0.019 + grip * 0.004) * Math.cos(v * TAU)
    return V(s * r, c * r + Math.max(0, -c - 0.82) * 0.089, (0.0205 + grip * 0.006) * Math.sin(v * TAU))
  }
  b.panel(detail ? 132 : 60, detail ? 24 : 10, ring, 0x272b2d, 3)
  const accent = hatch ? 0x4dced2 : 0xff732b
  b.panel(8, 24, (u, v) => ring(0.008 * (u * 2 - 1), v).multiplyScalar(1.011), accent, 2)
  for (const k of [-1, 1]) {
    const blade = (u: number, v: number, z: number) =>
      V(
        k * (0.044 + 0.139 * u),
        mix(-0.039 + 0.008 * u, 0.032 + 0.009 * u, v) + 0.007 * Math.cos(Math.PI * u),
        z - 0.019 * u,
      )
    b.panel(11, 4, (u, v) => blade(u, v, 0.021), 0x4b535a, 1)
    b.panel(9, 3, (u, v) => blade(u, v, 0.025), ink)
    b.tube(
      line(14, (u) => blade(u, 0.035, 0.025)),
      0.0046,
      metal,
      1,
      8,
    )
    b.tube(
      line(14, (u) => blade(u, 0.963, 0.024)),
      0.0033,
      metal,
      1,
      7,
    )
    b.tube(
      line(14, (u) => V(k * (0.02 + 0.022 * u), -0.043 - 0.122 * u, 0.029 - 0.028 * u)),
      0.012,
      metal,
      1,
      8,
    )
    if (detail) {
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 2; i++) {
          const x = k * (0.085 + j * 0.021),
            y = 0.012 - i * 0.023
          pad(b, x, y, 0.021, 0.018, 0.018, 0.014, 0x34383e, 0, 0.45, 12)
          b.box(x, y, 0.029, 0.007, 0.0014, 0.001, 0xb7c3cb, 2)
          if (j === 1 && !i) b.box(x, y, 0.029, 0.0014, 0.007, 0.001, 0xb7c3cb, 2)
        }
      for (let j = 0; j < 78; j++) {
        const a = (0.035 + j * 0.00536) * k
        b.bar(ring(a, 0.378), ring(a + 0.0029 * k, 0.352), 0.00105, stitch, 0, 4)
      }
    }
  }
  b.quad(
    V(-0.018, -0.043, 0.029),
    V(0.018, -0.043, 0.029),
    V(0.04, -0.161, 0.008),
    V(-0.04, -0.161, 0.008),
    ink,
  )
  pad(b, 0, -0.004, 0.024, 0.148, 0.119, 0.052, shadow, 0, 0.65, 32)
  pad(b, 0, -0.004, 0.034, 0.141, 0.108, 0.041, leather, 3, 0.71, 30)
  for (let i = -1; i <= 1; i++)
    b.rod(
      [i * 0.011 - 0.007, -0.011, 0.057],
      [i * 0.011 + 0.006, 0.008, 0.057],
      0.0036,
      i === 0 ? accent : 0xb1b9bd,
      1,
      5,
    )
}
function textiles(common: Common) {
  return new T.ShaderMaterial({
    uniforms: { ...common },
    vertexShader: vertex,
    side: T.DoubleSide,
    fragmentShader:
      shared +
      attrs +
      `
   void main(){
    vec3 e=normalize(cameraPosition-p),n=normalize(N);
    if(dot(n,e)<0.) n=-n;
    float facing=sat(dot(n,e));
    vec3 r=reflect(-e,n);
    float up=sat(.5+n.y*.5);
    float key=pow(sat(dot(n,normalize(vec3(.24,1.,-.32)))),2.);
    float edge=pow(1.-facing,3.);
    float metal=step(.5,kind)*(1.-step(1.5,kind));
    float grain=texture2D(uNoise,(local.xy+local.zx)*vec2(1.24,2.83)).b-.5;
    float shine=pow(sat(1.-abs(r.y-.61)),metal>.5?13.:28.);
    float strip=pow(.5+.5*cos((p.z+local.x*.68)*.666),4.);
    float passing=exp(-abs(sin((p.x+p.z*.72)*.183))*6.);
    vec3 blue=vec3(.75,.90,1.06);
    vec3 amber=vec3(1.,.46,.104);
    vec3 light=mix(blue*(.56+.31*up+.22*key+.19*passing),
      amber*(.59+.29*key+strip*(.89+.65*up))+vec3(.13,.15,.17),uRoof);
    vec3 col=C*light*(.73+.27*up)+grain*.021;
    col+=light*(edge*(.086+.28*metal)+shine*(.056+.35*metal))*(.46+.54*up);
    col+=amber*uRoof*strip*(.068*up+.061*metal);
    if(kind>2.5){
      vec2 dots=fract(tex*vec2(155.,27.))-.5;
      col*=1.-(1.-smoothstep(.13,.27,length(dots)))*.28;
    }else if(kind>1.5)col=C*(.84+.16*up);
    gl_FragColor=vec4(haze(col,p),1.);
   }`,
  })
}
function display() {
  const map = texture(768, 288, () => {})
  const g = (map.image as HTMLCanvasElement).getContext('2d')!
  map.generateMipmaps = false
  map.minFilter = T.LinearFilter
  let last = ''
  function update(car?: Car) {
    const speed = Math.round((car?.speed ?? 0) * 3.6)
    const gear = car?.gear ?? 1,
      rpm = Math.round((car?.rpm ?? 960) / 50) * 50
    const signature = speed + '/' + gear + '/' + rpm
    if (signature === last) return
    last = signature
    g.fillStyle = '#080f16'
    g.fillRect(0, 0, 768, 288)
    const face = (s: string, x: number, y: number, size: number, color: string) => {
      g.fillStyle = color
      g.font = 'bold ' + size + 'px "Roboto Condensed Variable", Arial'
      g.textAlign = 'center'
      g.fillText(s, x, y)
    }
    const gradient = g.createLinearGradient(0, 0, 0, 288)
    gradient.addColorStop(0, '#132530')
    gradient.addColorStop(1, '#04080d')
    g.fillStyle = gradient
    g.fillRect(0, 0, 768, 288)
    g.strokeStyle = '#335162'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(38, 88)
    g.lineTo(732, 88)
    g.stroke()
    for (let i = 0; i < 32; i++) {
      g.fillStyle = i > rpm / 250 ? '#202e36' : i > 26 ? '#ff4121' : i > 21 ? '#ffab5b' : '#94ede4'
      g.fillRect(44 + i * 21, 50, 16, 23)
      if (i % 4 === 0) face(String(i / 4), 50 + i * 21, 40, 26, i > 24 ? '#ff593c' : '#c4d3db')
    }
    face(String(speed), 367, 225, 179, '#f1fbff')
    face('КМ/Ч', 365, 262, 27, '#9dbacb')
    face(gear < 0 ? 'R' : String(gear), 586, 210, 106, '#ff793c')
    face('ПЕРЕДАЧА', 588, 251, 19, '#a9c0cf')
    face(String(rpm), 151, 192, 48, '#bddce9')
    face('ОБ/МИН', 148, 231, 21, '#789caf')
    if (rpm >= 7380)
      for (const x of [61, 705]) {
        g.fillStyle = '#ff472c'
        g.fillRect(x, 109, 12, 86)
      }
    map.needsUpdate = true
  }
  update()
  return { map, update }
}
function surface(map: T.Texture, w: number, h: number, flipped = false) {
  const material = new T.ShaderMaterial({
    uniforms: { screen: { value: map }, flip: { value: flipped ? 1 : 0 } },
    vertexShader:
      'varying vec2 tc; void main(){ tc=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D screen;uniform float flip; varying vec2 tc;
 void main(){
    vec2 corner=max(abs(tc-.5)-vec2(.471,.411),0.)*vec2(3.4,1.);
    if(length(corner)>.089)discard;
    vec3 c=texture2D(screen,vec2(mix(tc.x,1.-tc.x,flip),tc.y)).rgb;
    gl_FragColor=vec4(mix(c,c*vec3(.88,.98,1.)+vec3(.016,.024,.03),flip),1.);
 }`,
  })
  return new T.Mesh(new T.PlaneGeometry(w, h), material)
}
export function interior(common: Common, detail: boolean, id: CarId, mirror?: T.Texture) {
  const root = new T.Group(),
    shell = new Batch(),
    wheel = new Batch()
  const trim = textiles(common)
  root.name = 'Салон'
  cockpitShell(shell, detail, id === 'briz')
  steeringMesh(wheel, detail, id === 'briz')
  const fixed = shell.mesh(trim)
  fixed.name = 'Панель, кресла и стойки'
  const column = new T.Group()
  column.position.set(WHEEL_X, 0.742, -0.18)
  column.rotation.x = -0.253
  const ring = wheel.mesh(trim)
  ring.name = 'Руль'
  column.add(ring)
  root.add(fixed, column)
  const cluster = detail ? display() : null
  if (cluster) {
    const gauge = surface(cluster.map, 0.346, 0.123)
    gauge.position.set(WHEEL_X, 0.93, -0.574)
    gauge.rotation.x = -0.124
    gauge.name = 'Приборы'
    root.add(gauge)
  }
  if (detail && mirror) {
    const glass = surface(mirror, 0.284, 0.074, true)
    glass.position.set(-0.072, 1.264, -0.274)
    glass.name = 'Зеркало'
    root.add(glass)
  }
  return {
    root,
    ring,
    update(car?: Car) {
      ring.rotation.z = steeringRotation(car?.steerAngle ?? 0)
      cluster?.update(car)
    },
  }
}

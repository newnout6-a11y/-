import * as T from 'three'
import { TAU } from '../math'
import { road, elevation } from '../simulation/track'

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export type Vec = T.Vector3
export const at = (s: number, d = 0, y = 0) => {
  const p = road(s, d)
  return V(p.x, elevation(s) + y, -p.y)
}
export const rgb = (color: number) =>
  V(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255)
export function texture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const tex = new T.CanvasTexture(canvas)
  tex.anisotropy = 4
  return tex
}

// Batch generated solids by sector. A small material number travels with each
// vertex so a structure, its windows and its lights can share a single draw.
export class Batch {
  private positions: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private kind: number[] = []
  private indices: number[] = []
  private uvs: number[] = []
  private c = 1
  private n = 0
  private origin = V()
  get count() {
    return this.kind.length
  }

  frame(origin: Vec = V(), heading = 0) {
    this.c = Math.cos(heading)
    this.n = Math.sin(heading)
    this.origin = origin
    return this
  }
  local(s: number, d = 0, y = 0) {
    return this.frame(at(s, d, y), road(s).h)
  }
  point(x: number, y: number, z: number) {
    return V(
      this.origin.x + this.c * x - this.n * z,
      this.origin.y + y,
      this.origin.z + this.n * x + this.c * z,
    )
  }
  private vertex(p: Vec, color: number, style: number, normal: Vec, u: number, v: number) {
    this.positions.push(p.x, p.y, p.z)
    this.normals.push(normal.x, normal.y, normal.z)
    this.colors.push(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255)
    this.kind.push(style)
    this.uvs.push(u, v)
  }
  quad(a: Vec, b: Vec, c: Vec, d: Vec, color: number, style = 0) {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize()
    const i = this.count
    this.vertex(a, color, style, n, 0, 0)
    this.vertex(b, color, style, n, 1, 0)
    this.vertex(c, color, style, n, 1, 1)
    this.vertex(d, color, style, n, 0, 1)
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  box(x: number, y: number, z: number, w: number, h: number, l: number, color: number, style = 0) {
    const corner = (i: number, j: number, k: number) =>
      this.point(x + (i * w) / 2, y + (j * h) / 2, z + (k * l) / 2)
    const a = corner(-1, -1, -1),
      b = corner(1, -1, -1),
      c = corner(1, 1, -1),
      d = corner(-1, 1, -1)
    const e = corner(-1, -1, 1),
      f = corner(1, -1, 1),
      g = corner(1, 1, 1),
      m = corner(-1, 1, 1)
    this.quad(d, c, b, a, color, style)
    this.quad(e, f, g, m, color, style)
    this.quad(b, c, g, f, color, style)
    this.quad(a, e, m, d, color, style)
    this.quad(d, m, g, c, color, style)
    this.quad(a, b, f, e, color, style)
  }
  bar(a: Vec, b: Vec, r: number, color: number, style = 0, sides = 4, radiusEnd = r) {
    const axis = b.clone().sub(a).normalize()
    if (!axis.lengthSq()) return
    const u = V()
      .crossVectors(axis, Math.abs(axis.y) > 0.98 ? V(0, 0, 1) : V(0, 1, 0))
      .normalize()
    const v = axis.clone().cross(u)
    let p = V(),
      q = V()
    for (let i = 0; i <= sides; i++) {
      const t = (TAU * (i + 0.5)) / sides
      const offset = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t))
      const nextP = a.clone().addScaledVector(offset, r),
        nextQ = b.clone().addScaledVector(offset, radiusEnd)
      if (i) this.quad(p, nextP, nextQ, q, color, style)
      p = nextP
      q = nextQ
    }
  }
  rod(
    a: [number, number, number],
    b: [number, number, number],
    r: number,
    color: number,
    style = 0,
    sides = 4,
    end = r,
  ) {
    this.bar(this.point(...a), this.point(...b), r, color, style, sides, end)
  }
  tube(path: Vec[], r: number, color: number, style = 0, sides = 5) {
    for (let i = 1; i < path.length; i++) this.bar(path[i - 1], path[i], r, color, style, sides)
  }
  // Bicontinuous panels use shared, averaged normals. Split a panel at a crease.
  panel(
    cols: number,
    rows: number,
    shape: (u: number, v: number) => Vec,
    color: number,
    style = 0,
    flip = false,
  ) {
    const start = this.count
    const data: Vec[] = []
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) data.push(shape(i / cols, j / rows))
    const stride = cols + 1
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const k = j * stride + i,
          index = k + start
        const du = data[i < cols ? k + 1 : k].clone().sub(data[i ? k - 1 : k])
        const dv = data[j < rows ? k + stride : k].clone().sub(data[j ? k - stride : k])
        const normal = du.cross(dv).normalize()
        if (flip) normal.negate()
        this.vertex(data[k], color, style, normal, i / cols, j / rows)
        if (i && j)
          this.indices.push(index - stride - 1, index - stride, index, index - stride - 1, index, index - 1)
      }
  }

  build() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    g.setAttribute('tint', new T.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('style', new T.Float32BufferAttribute(this.kind, 1))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    g.setIndex(this.indices)
    g.computeBoundingSphere()
    return g
  }
  mesh(material: T.Material) {
    return new T.Mesh(this.build(), material)
  }
}

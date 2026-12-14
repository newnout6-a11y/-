import * as T from 'three'
import { clamp, randomStream, short } from '../math'
import { inTunnel, LENGTH, elevation } from '../simulation/track'
import type { Race } from '../simulation/race'
import { type Common, shared } from './atmosphere'

export function rainfall(common: Common, yard = false) {
  const rand = randomStream(3827)
  const count = 5100
  const data: number[] = [],
    ends: number[] = []
  for (let i = 0; i < count; i++) {
    const x = rand() * 58,
      y = rand() * 19,
      z = rand() * 58
    const seed = rand()
    data.push(x, y, z, x, y, z)
    ends.push(0, seed, 1, seed)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(data, 3))
  geo.setAttribute('end', new T.Float32BufferAttribute(ends, 2))
  const mat = new T.ShaderMaterial({
    uniforms: common,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader:
      shared +
      `
      attribute vec2 end;
      varying float alpha;
      varying vec3 color;
      void main(){
        vec3 size=vec3(58.,19.,58.);
        vec3 wind=vec3(3.51+sin(position.y),-16.-end.y*8.,1.61);
        vec3 p=mod(position+wind*uTime-cameraPosition+.5*size,size)-.5*size;
        float distanceToEye=length(p);
        vec3 world=p+cameraPosition;
        float sun=beams(world);
        alpha=(.022+.093*end.y*end.y+.15*sun)*(.62+end.x*.38);
        alpha*=smoothstep(.95,3.2,distanceToEye)*(1.-smoothstep(15.,28.,distanceToEye));
        alpha*=${yard ? 'smoothstep(10.12,10.8,world.z)*1.8' : '1.-roofAt(world)'};
        alpha*=smoothstep(-.1,.4,world.y-uFocus.y);
        color=mix(vec3(.62,.82,1.),vec3(1.,.77,.51),sun*.26);
        vec3 delta=(wind-uHead*uSpeed)*(.0085+.010*end.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(world+end.x*delta,1.);
      }`,
    fragmentShader: `
      varying float alpha;
      varying vec3 color;
      void main(){gl_FragColor=vec4(color,alpha);}
    `,
  })
  const rain = new T.LineSegments(geo, mat)
  rain.frustumCulled = false
  rain.renderOrder = 108
  return rain
}

const capacity = 1700
export class Spray {
  root: T.Points<T.BufferGeometry, T.ShaderMaterial>
  private p = new Float32Array(capacity * 3)
  private vel = new Float32Array(capacity * 3)
  private age = new Float32Array(capacity).fill(2)
  private lifetime = new Float32Array(capacity)
  private mist = new Float32Array(capacity * 3)
  private emission: number[] = []
  private index = 0
  private rand = randomStream(234)
  wake = 0
  constructor(common: Common) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage))
    g.setAttribute('state', new T.BufferAttribute(this.mist, 3).setUsage(T.DynamicDrawUsage))
    const m = new T.ShaderMaterial({
      uniforms: { ...common, viewport: { value: 720 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 state;
        varying vec3 data;
        uniform float viewport;
        void main() {
          vec4 p=viewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*p;
          gl_PointSize=clamp(state.x*viewport*projectionMatrix[1][1]*.5/max(.1,-p.z),1.,440.);
          data=state;
          data.y*=smoothstep(.6,2.8,-p.z);
        }`,
      fragmentShader: `
        varying vec3 data;
        void main(){
          vec2 d=gl_PointCoord*2.-1.;
          float alpha=pow(max(0.,1.-dot(d,d)),2.)*data.y;
          gl_FragColor=vec4(mix(vec3(.71,.799,.884),vec3(1.,.247,.127),data.z),alpha);
        }`,
    })
    this.root = new T.Points(g, m)
    this.root.renderOrder = 106
    this.root.frustumCulled = false
  }
  clear() {
    this.age.fill(2)
    this.emission.fill(0)
    this.wake = 0
  }
  update(r: Race, dt: number, quality: number, height: number) {
    this.root.material.uniforms.viewport.value = height
    const rand = this.rand
    let close = 0
    for (const c of r.cars) {
      if (inTunnel(c.s) || c.speed < 4 || r.standings[c.id].dnf) continue
      const gap = short(r.me.s, c.s, LENGTH)
      if (Math.abs(gap) > 89) continue
      if (c !== r.me && gap > 1.5 && gap < 25) {
        const dx = Math.abs(c.on.d - r.me.on.d)
        close = Math.max(
          close,
          clamp(1 - dx / (2.6 + gap * 0.069)) * clamp(1 - gap / 26) * clamp(c.speed / 22) * (0.73 + c.wet),
        )
      }
      const sin = Math.sin(c.h),
        cos = Math.cos(c.h)
      this.emission[c.id] ??= 0
      this.emission[c.id] +=
        dt * (0.55 + 0.23 * quality) * clamp(c.speed / 32) * (0.23 + c.wet * 1.07) * (c === r.me ? 552 : 908)
      while (this.emission[c.id] >= 1) {
        this.emission[c.id]--
        const sign = rand() > 0.5 ? 1 : -1
        const side = sign * (0.78 + 0.19 * rand())
        const i = this.index++ % capacity,
          k = i * 3
        const back = 1.6 + rand() * Math.min(1.9, dt * c.speed * 1.36)
        const energy = (0.61 + c.wet) * clamp(c.speed / 25)
        this.p[k] = c.x + side * cos - sin * back
        this.p[k + 1] = elevation(c.s) + 0.084
        this.p[k + 2] = -c.y + side * sin + cos * back
        const speed = rand() * 5 + 1.6
        this.vel[k] = -sin * speed + cos * sign * rand() * 3
        this.vel[k + 1] = (0.72 + rand() * 4.3) * energy
        this.vel[k + 2] = cos * speed + sin * sign * rand() * 3
        this.age[i] = 0
        this.lifetime[i] = (0.41 + rand() * 0.57) * clamp(0.39 + energy)
        this.mist[k + 2] = c.braking ? 0.74 : 0.23
      }
    }
    this.wake = close
    for (let i = 0; i < capacity; i++) {
      const k = i * 3,
        t = (this.age[i] += dt)
      if (t >= this.lifetime[i]) {
        this.mist[k] = this.mist[k + 1] = 0
        continue
      }
      const f = t / this.lifetime[i],
        fine = i % 4 === 0
      this.p[k] += this.vel[k] * dt
      this.p[k + 1] += this.vel[k + 1] * dt
      this.p[k + 2] += this.vel[k + 2] * dt
      this.vel[k + 1] -= dt * (fine ? 12 : 2.4)
      this.mist[k] = fine ? 0.05 + 0.08 * f : 0.39 + f * 2.96
      this.mist[k + 1] = (fine ? 0.62 : 0.14) * (1 - f) * (1 - 0.53 * f)
      this.mist[k + 2] *= Math.exp(-dt * 6.5)
    }
    this.root.geometry.attributes.position.needsUpdate = true
    this.root.geometry.attributes.state.needsUpdate = true
  }
}

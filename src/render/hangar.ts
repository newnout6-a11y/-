import * as T from 'three'
import { TAU } from '../math'
import { road } from '../simulation/track'
import { at, Batch, texture, V } from './geometry'
import { Lights } from './glow'
import { attrs, shared, vertex, type Common } from './atmosphere'

export const HANGAR_S = 2108
const rustColor = 0x8a533c
const iron = 0x34404a,
  black = 0x15212b,
  stripe = 0xf76429,
  white = 0xdcebef,
  steel = 0x718996
export function dockPosition() {
  return { origin: at(HANGAR_S, -23.2, 0.018), yaw: Math.PI / 2 - road(HANGAR_S).h }
}
function stencil() {
  return texture(1536, 768, (c) => {
    c.fillStyle = '#102331'
    c.fillRect(0, 0, 1536, 768)
    c.fillStyle = '#ea652a'
    c.fillRect(0, 0, 1536, 15)
    c.fillRect(0, 377, 1536, 7)
    for (let i = 0; i < 3; i++) {
      const x = 44 + i * 64
      c.beginPath()
      c.moveTo(x, 233)
      c.lineTo(x + 79, 92)
      c.lineTo(x + 124, 92)
      c.lineTo(x + 44, 233)
      c.fill()
    }
    c.fillStyle = '#deeff5'
    c.font = 'italic bold 210px Arial'
    c.fillText('ДОК', 355, 247)
    c.fillStyle = '#ff7036'
    c.font = 'italic bold 305px Arial'
    c.fillText('07', 1071, 296)
    c.fillStyle = '#8caeb8'
    c.font = 'bold 46px Arial'
    c.fillText('С Е В Е Р Н Ы Й   П О Р Т     /     С М Е Н А   0 3', 45, 328)
    c.fillStyle = '#dfe8e8'
    c.font = 'italic bold 114px Arial'
    c.fillText('СЕРВИС   /   ДОК  07', 42, 527)
    c.fillStyle = '#526d7a'
    c.fillRect(45, 583, 1445, 4)
    c.fillStyle = '#fa783e'
    c.font = 'bold 73px Arial'
    c.fillText('Т Е Х Н И Ч Е С К А Я    З О Н А', 41, 692)
  })
}
function hangarMaterial(common: Common) {
  return new T.ShaderMaterial({
    uniforms: { ...common, mark: { value: stencil() } },
    vertexShader: vertex,
    side: T.DoubleSide,
    fragmentShader:
      shared +
      attrs +
      `
    uniform sampler2D mark;
    void main(){
     vec3 n=normalize(N),e=normalize(cameraPosition-p);
     vec2 st=abs(n.y)>.61?p.xz:vec2(abs(n.x)>.61?p.z:p.x,p.y);
     vec3 noise=texture2D(uNoise,st*.062).rgb-.5;
     float grain=texture2D(uNoise,st*.327).b-.5;
     float edge=pow(1.-abs(dot(e,n)),4.);
     float up=abs(n.y);
     float cone=pow(sat(1.-abs(abs(p.x)-4.)*.151),2.);
     vec3 light=vec3(.41,.603,.74)*(.76+.24*abs(n.z)+.15*up)+.16*cone;
     light+=vec3(.12,.214,.244)*smoothstep(0.,8.,p.y);
     vec3 c=C*light*(.88+noise.x*.5+grain*.152)+edge*.086;
     if(kind>.5&&kind<1.5)c=C*1.21;
     else if(kind>1.5&&kind<2.5){
       float ridge=smoothstep(.43,.452,abs(fract(st.x*3.65)-.5));
       c*=.86+.163*ridge;
       c+=vec3(.073,.143,.187)*pow(.5+.5*cos(st.x*1.044),6.)*smoothstep(1.,5.,p.y);
       c+=vec3(.2,.092,.017)*exp(-abs(p.y-1.11)*.81);
     }else if(kind>2.5&&kind<3.5)c=texture2D(mark,vec2(tex.x,.5+.5*tex.y)).rgb;
     else if(kind>3.5&&kind<4.5)c=texture2D(mark,vec2(tex.x,tex.y*.5)).rgb;
     else if(kind>4.5&&kind<5.5)c=C*(.79+.21*sin(uTime*10.));
     else if(kind>5.5) {
       vec2 q=abs(fract(st/3.)-.5);
       float seam=1.-smoothstep(.485,.499,max(q.x,q.y));
       vec3 sky=vec3(.106,.16,.19);
       c=mix(c,sky,.31)+grain*.036+noise.x*.05;
       c*=.72+.28*seam;
       c+=vec3(.15,.18,.18)*edge;
       if(uHero>1.5){
          vec2 d=abs(p.xz)/vec2(1.03,2.24);
          float nearCar=1.-smoothstep(0.65,1.78,max(d.x,d.y));
          vec2 w=abs(p.xz)-vec2(.852,1.309);
          float tyre=1.-smoothstep(.073,.381,length(w*vec2(1.1,.8)));
          c+=vec3(.082,.119,.132)*exp(-.043*dot(p.xz,p.xz));
          vec3 ray=reflect(-e,n);
          vec2 lamp=p.xz+ray.xz*(4.44/max(.01,ray.y));
          float halo=abs(length(lamp)-4.+noise.y*.75);
          c+=vec3(.12,.2,.23)*exp(-halo*2.44)*edge;
          c+=vec3(.09,.041,.02)*smoothstep(2.9,8.,p.z);
          c*=1.-.72*nearCar;
          c*=1.-.86*tyre;
       }
     }
     gl_FragColor=vec4(haze(c,p),1.);
    }`,
  })
}
function truck() {
  const b = new Batch()
  b.box(0, 0.543, 0, 1.46, 0.796, 2.38, 0xe88c33)
  b.box(0, 0.412, 0, 1.5, 0.2, 2.426, black)
  b.box(0, 1.015, -0.73, 1.423, 0.26, 0.761, stripe)
  b.box(0, 2.39, -0.15, 1.46, 0.116, 1.856, iron)
  b.box(0, 2.541, -0.648, 0.19, 0.19, 0.181, 0xff6b10, 5)
  for (const x of [-0.636, 0.636]) {
    b.rod([x, 0.84, -0.955], [x, 2.39, -0.955], 0.066, black)
    b.rod([x, 0.875, 0.864], [x, 2.39, 0.694], 0.066, black)
    for (const z of [-0.769, 0.763]) {
      b.rod([x * 0.95, 0.29, z], [x * 1.33, 0.29, z], 0.304, black, 0, 16)
      b.rod([x * 1.29, 0.29, z], [x * 1.34, 0.29, z], 0.158, steel, 0, 12)
    }
    b.box(x * 0.837, 1.322, 1.29, 0.137, 2.56, 0.166, black)
    b.box(x * 0.81, 0.44, 1.957, 0.134, 0.082, 1.409, steel)
    b.box(x, 1.09, 1.038, 0.161, 0.149, 0.22, 0xffc069, 1)
  }
  b.box(0, 1.297, -0.423, 0.53, 0.744, 0.117, ink)
  b.rod([0, 1.018, 0], [0, 1.663, -0.215], 0.237, 0xcf4d1f, 0, 10)
  b.rod([0, 1.63, -0.169], [0, 1.917, -0.178], 0.146, black, 0, 10)
  b.rod([0, 1.873, -0.178], [0, 1.966, -0.178], 0.174, 0xff8a37, 0, 12)
  for (const k of [-1, 1]) b.rod([k * 0.191, 1.52, -0.144], [k * 0.201, 1.324, 0.391], 0.073, 0xfa682d)
  return b
}
const ink = 0x12202a
export function hangar(common: Common, detailed = false) {
  const group = new T.Group(),
    b = new Batch(),
    light = new Lights(),
    material = hangarMaterial(common)
  group.name = 'Док 07 · Ремонтный ангар'
  b.box(0, -0.156, 0, 32, 0.29, 20, 0x425464, 6)
  b.box(0, 4.367, -9.81, 32, 9, 0.417, 0x425463, 2)
  b.box(0, 8.68, 0, 32, 0.423, 20, 0x253644, 2)
  b.box(0, 7.99, 9.765, 32, 2.12, 0.572, steel, 2)
  b.box(0, 7.879, 10.16, 14.52, 2.02, 0.238, black)
  const sign = (x: number, y: number, z: number, w: number, h: number, kind: number) => {
    b.quad(
      V(x - w / 2, y - h / 2, z),
      V(x + w / 2, y - h / 2, z),
      V(x + w / 2, y + h / 2, z),
      V(x - w / 2, y + h / 2, z),
      white,
      kind,
    )
  }
  sign(0, 7.925, 10.3, 11.83, 1.936, 3)
  sign(0, 4.47, -9.476, 10.55, 2.64, 3)
  for (const k of [-1, 1]) {
    b.box(k * 15.74, 4.152, 0, 0.512, 8.8, 20, steel, 2)
    b.box(k * 12.33, 3.53, 9.78, 7.24, 7.32, 0.384, 0x38434f, 2)
    b.box(k * 12.33, 3.032, 10.007, 6.03, 4.56, 0.098, black)
    sign(k * 12.37, 3.1, 10.09, 5.766, 1.85, 4)
    b.box(k * 8.64, 3.42, 9.78, 0.423, 7.84, 0.934, iron)
    b.box(k * 8.64, 3.414, 10.274, 0.167, 6.92, 0.112, stripe, 1)
    b.box(k * 14.637, 5.266, 0, 0.078, 0.161, 18.11, 0x79c9ff, 1)
    for (let i = 0; i < 7; i++) {
      const z = -8.9 + 3 * i
      b.box(k * 15.085, 4.494, z, 0.287, 8.49, 0.232, iron)
      b.box(k * 15.092, 1.099, z, 0.342, 2.056, 0.288, stripe)
      b.box(k * 13.778, 7.614, z, 3.02, 0.221, 0.238, black)
      b.rod([k * 14.88, 5.938, z], [k * 11.73, 8.14, z], 0.16, steel)
      b.box(k * 5.075, 7.891, z, 6.702, 0.089, 0.231, white, 1)
    }
    b.box(k * 7.891, 4.37, -9.465, 0.24, 8.645, 0.296, black)
    for (let i = 0; i < 7; i++) {
      b.box(k * (1.08 + i * 1.887), 6.855, -9.458, 1.764, 1.246, 0.068, i % 3 === 0 ? 0x4786a0 : 0x7cb8d1, 1)
      b.box(k * (1.08 + i * 1.887), 6.841, -9.39, 1.781, 0.053, 0.088, ink)
    }
    b.box(k * 5.512, 1.853, -9.389, 10.85, 0.121, 0.155, 0xed6229, 1)
    b.box(k * 8, 7.06, 10.265, 1.912, 0.146, 0.111, white, 1)
    light.add(V(k * 7.968, 7, 10.37), 0x98ecff, 5, 1.4)
    light.add(V(k * 8.64, 1.251, 10.411), 0xff6c32, 3.39, 1)
    for (let j = 0; j < 5; j++) {
      const x = k * (4.5 + 2.12 * j)
      b.box(x, 0.59, -8.447, 1.814, 1.155, 0.827, j % 3 ? 0x42515d : stripe)
      b.box(x, 1.224, -8.42, 1.91, 0.094, 0.955, steel)
      for (let i = 0; i < 3; i++) b.box(x, 0.52 + 0.214 * i, -8.01, 1.583, 0.034, 0.039, black)
    }
    for (let j = 0; j < 4; j++) {
      const x = k * (1.32 + j * 2.028)
      b.box(x, 3.077, -9.27, 0.207, 1.87, 0.153, 0x8bc3d5, 1)
      b.box(x, 0.05, 3.734, 0.15, 0.045, 7.819, 0xbdd4d6)
    }
  }
  for (let j = 0; j < 5; j++) {
    const z = -8.2 + 4.04 * j
    b.box(0, 7.981, z, 30, 0.125, 0.319, iron)
    b.box(0, 7.131, z, 30, 0.092, 0.208, steel)
    for (let i = 0; i < 16; i++) {
      b.rod([-15 + i * 1.875, 7.91, z], [-14.061 + i * 1.875, 7.166, z], 0.051, steel)
      b.rod([-14.061 + i * 1.875, 7.166, z], [-13.125 + i * 1.875, 7.91, z], 0.051, steel)
    }
  }
  if (detailed) {
    // Mark the lift without putting any markings beneath the tyres.
    for (const k of [-1, 1]) {
      b.box(k * 1.69, -0.008, 0, 0.055, 0.009, 6.42, 0xd18c55)
      for (const h of [-1, 1]) {
        b.box(k * 1.39, -0.008, h * 3.177, 0.66, 0.009, 0.074, stripe)
        for (let j = 0; j < 6; j++) {
          const x = k * (1.97 + j * 0.198)
          b.bar(V(x, -0.005, h * 3.121), V(x + 0.217, -0.005, h * 2.594), 0.059, 0x989680)
        }
      }
    }
    // Open door. This yard is outside the garage, well beyond the orbit limit.
    b.box(0, -0.18, 51, 156, 0.312, 82, 0x384f5b, 6)
    for (const x of [-19, -8, 3, 14, 25]) {
      b.box(x, 1.32, 27, 10.72, 2.65, 3.21, x === 3 ? 0xb95e30 : 0x33465b, 2)
      if (x !== -8) b.box(x, 4.01, 27, 10.72, 2.65, 3.21, x === -19 ? 0xab4928 : 0x48586c, 2)
      b.rod([x, 0, 32], [x, 13.2, 32], 0.12, steel)
      b.box(x, 13.1, 31.54, 1.82, 0.22, 1.22, white, 1)
      light.add(V(x, 13.07, 30.7), 0xffb157, 12, 1.27)
    }
    for (const x of [-6, 5, 15]) {
      b.rod([x, 0, 45], [x, 23, 45], 0.53, iron)
      b.rod([x - 4, 0, 45], [x, 18, 45], 0.39, rustColor)
      b.rod([x, 22.95, 45], [x + 14, 18, 45], 0.124, iron)
      b.box(x, 18, 45, 31, 0.982, 0.71, rustColor)
      b.box(x, 23.55, 45, 0.555, 0.7, 0.69, 0xea410e, 5)
    }
    for (const k of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = k * (9.11 + i * 1.235)
        b.box(x, 2.454, -8.051, 0.088, 4.892, 0.145, stripe)
        for (let j = 0; j < 3; j++) {
          b.box(x, 1.46 + j * 1.249, -8.379, 1.236, 0.087, 0.937, steel)
          b.box(x + 0.328, 1.92 + j * 1.249, -8.379, 0.97, 0.807, 0.701, (i + j) % 2 ? 0x564742 : 0x445762, 2)
        }
      }
      for (const z of [-6.812, 5.617]) {
        b.box(k * 6.711, 1.803, z, 0.231, 3.627, 0.402, iron)
        b.box(k * 6.711, 2.031, z, 0.251, 2.89, 0.273, 0xc6ecff, 1)
        b.box(k * 6.648, 0.05, z, 1.096, 0.079, 0.705, black)
      }
      for (let i = 0; i < 4; i++) {
        const x = k * (5.228 + 0.09 * i)
        b.rod([x, 6.913, -9.02], [x, 6.913, 9.21], 0.052, i % 2 ? stripe : steel, 0, 9)
      }
      for (let j = 0; j < 4; j++) {
        const x = k * (8.7 + 0.712 * j)
        b.rod([x, 0.03, -5.078], [x, 1.174, -5.078], 0.303, j % 2 ? 0xad5735 : 0x487a84, 0, 18)
        for (const y of [0.12, 0.89, 1.14]) b.rod([x, y, -5.078], [x, y + 0.053, -5.078], 0.317, iron, 0, 18)
      }
      for (let j = 0; j < 6; j++) {
        const x = k * (5.923 + 0.033 * j)
        b.rod([x, 0.03, 1.26], [x, 0.226, 1.26], 0.456, black, 0, 22)
      }
    }
    // Suspended inspection light.
    for (let i = 0; i < 56; i++) {
      const a = (i * TAU) / 56,
        c = ((i + 1) * TAU) / 56
      for (const y of [4.44, 4.49])
        b.rod(
          [3.99 * Math.cos(a), y, 3.99 * Math.sin(a)],
          [3.99 * Math.cos(c), y, 3.99 * Math.sin(c)],
          0.055,
          y < 4.46 ? 0xcdedff : iron,
          y < 4.46 ? 1 : 0,
          6,
        )
      if (i % 14 === 0)
        b.rod(
          [3.99 * Math.cos(a), 4.53, 3.99 * Math.sin(a)],
          [3.99 * Math.cos(a), 7.8, 3.99 * Math.sin(a)],
          0.014,
          iron,
        )
    }
  }
  const lift = truck().mesh(material)
  lift.rotation.y = Math.PI / 2
  const glows = light.build(common)
  group.add(b.mesh(material), glows, lift)
  return {
    group,
    glows,
    update(t: number) {
      lift.position.set(10.04 * Math.sin(t * 0.142 - 0.73), 0, -6.744)
      lift.rotation.y = (Math.PI / 2) * Math.tanh(10 * Math.cos(t * 0.142 - 0.73))
    },
  }
}

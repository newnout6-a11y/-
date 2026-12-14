import * as T from 'three'
import { component } from './coachwork/assets'
import type { Car } from '../physics/vehicle'
import type { CarId } from '../physics/cars'
import { V, texture } from './geometry'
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
    vec3 col=C*light*(.73+.27*up)+grain*.028;
    col*=.80+.20*smoothstep(.44,.92,local.y+step(2.5,kind));
    col+=vec3(.018,.014,.011)*max(.0,n.y)*sat(1.-abs(local.z+.39));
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
      g.font = 'bold ' + size + 'px "Barlow Condensed", Arial'
      g.textAlign = 'center'
      g.fillText(s, x, y)
    }
    const gradient = g.createLinearGradient(0, 0, 0, 288)
    gradient.addColorStop(0, '#1b242a')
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
      g.fillStyle = i > rpm / 250 ? '#202e36' : i > 26 ? '#ff4121' : i > 21 ? '#ffab5b' : '#c9dedd'
      g.fillRect(44 + i * 21, 50, 16, 23)
      if (i % 4 === 0) face(String(i / 4), 50 + i * 21, 40, 26, i > 24 ? '#ff593c' : '#c4d3db')
    }
    face(String(speed), 367, 214, 162, '#f1fbff')
    face('KM/H', 365, 249, 25, '#9dbacb')
    face(gear < 0 ? 'R' : String(gear), 586, 210, 106, '#ffac50')
    face('GEAR', 588, 251, 19, '#a9c0cf')
    face(String(rpm), 151, 192, 50, '#bddce9')
    face('RPM', 148, 231, 21, '#789caf')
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
function surface(map: T.Texture, w: number, h: number, flipped = false, side = 0) {
  const material = new T.ShaderMaterial({
    uniforms: { screen: { value: map }, flip: { value: flipped ? 1 : 0 }, wing: { value: side } },
    vertexShader:
      'varying vec2 tc; void main(){ tc=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D screen;uniform float flip, wing; varying vec2 tc;
 void main(){
    vec2 corner=max(abs(tc-.5)-vec2(.471,.411),0.)*vec2(3.4,1.);
    if(length(corner)>.089)discard;
    vec2 at=vec2(mix(tc.x,1.-tc.x,flip),tc.y);
    if(abs(wing)>.5){
        if(length(max(abs(tc-.5)-vec2(.281,.19),0.)*vec2(1.59,1.))>.316)discard;
        at.x=at.x*.549+(wing<0.?.447:.004);
    }
    vec3 c=texture2D(screen,at).rgb;
    gl_FragColor=vec4(mix(c,c*vec3(.88,.98,1.)+vec3(.016,.024,.03),flip),1.);
 }`,
  })
  return new T.Mesh(new T.PlaneGeometry(w, h), material)
}
export function interior(common: Common, detail: boolean, id: CarId, mirror?: T.Texture) {
  const root = new T.Group()
  root.name = 'Cabin'
  if (id === 'briz') root.scale.set(0.922, 1.016, 0.936)
  const trim = textiles(common)
  // Only the seats and pillars can be distinguished through the tinted
  // backlight in chase view. Use the shared silhouette at medium and low
  // quality; preserve every control in the cockpit, menu and showroom.
  const fitted = new T.Group()
  const silhouette = new T.Mesh(component('TrafficSeats'), trim)
  silhouette.name = 'Rear silhouette'
  silhouette.visible = !detail
  root.add(silhouette)
  if (detail) root.add(fitted)
  if (detail) {
    const seats = new T.Mesh(component('Seats'), trim)
    seats.name = 'Seat bolsters and door sills'
    const fixed = new T.Mesh(component('Fascia'), trim)
    fixed.name = 'Instrument panel'
    fitted.add(seats, fixed)
  }
  const column = new T.Group()
  column.position.set(WHEEL_X, 0.742, -0.18)
  column.rotation.x = -0.253
  const ring = new T.Mesh(component('Yoke'), trim)
  ring.scale.setScalar(0.953)
  ring.name = 'Steering wheel'
  column.add(ring)
  if (detail) fitted.add(column)
  const cluster = detail ? display() : null
  if (cluster) {
    const gauge = surface(cluster.map, 0.381, 0.132)
    gauge.position.set(WHEEL_X, 0.906, -0.474)
    gauge.rotation.x = -0.124
    gauge.name = 'Instruments'
    fitted.add(gauge)
  }
  const wings = new T.Group()
  wings.visible = false
  if (detail && mirror) {
    const glass = surface(mirror, 0.284, 0.074, true)
    glass.position.set(-0.072, 1.264, -0.274)
    glass.name = 'Rear-view mirror'
    fitted.add(glass)
    // Reuse the existing rear camera. The two wing mirrors sample different
    // horizontal crops; there is no extra off-screen draw on mobile devices.
    wings.add(new T.Mesh(component('WingHousings'), trim))
    fitted.add(wings)
    for (const k of [-1, 1]) {
      const wing = surface(mirror, 0.231, 0.098, true, k)
      wing.rotation.y = k * 0.231
      wing.position.set(k * 0.991, 0.968, -0.484)
      wing.name = 'Wing mirror ' + (k < 0 ? 'L' : 'R')
      wings.add(wing)
    }
  }
  return {
    root,
    ring,
    update(car?: Car, firstPerson = false) {
      const reduced = !firstPerson && common.uQuality.value < 0.6 && common.uHero.value < 0.1
      fitted.visible = !reduced
      silhouette.visible = !detail || reduced
      wings.visible = firstPerson
      ring.rotation.z = steeringRotation(car?.steerAngle ?? 0)
      // Do not re-rasterize and upload an occluded 768×288 instrument map.
      if (!reduced) cluster?.update(car)
    },
  }
}

import { coachbuild, component } from './coachwork/assets'
export { preloadCarModels } from './coachwork/assets'
import type { Appearance } from '../simulation/entry'
import * as T from 'three'
import { clamp, TAU, wrap } from '../math'
import type { Car, Pose } from '../physics/vehicle'
import { elevation, grade, LENGTH, road, roof } from '../simulation/track'
import { cars, TYRE, type CarId } from '../physics/cars'
import { interior } from './interior'
import { V, rgb } from './geometry'
import { Lights } from './glow'
import { beads, detailing, paint } from './paint'
import type { Common } from './atmosphere'

const wheelColors = { silver: 0xb7c3c7, graphite: 0x454d57, bronze: 0xd58a45 }
const coats = { lacquer: 1, satin: 0.58, matte: 0.21 }
export const bodyLift = (s: number) => {
  const z = wrap(s, LENGTH)
  // Suspension follows the expansion joints and local road texture.
  const join = z > 355 && z < 862 ? Math.exp(-((((z - 355) % 24) - 12) ** 2) / 0.25) : 0
  return 0.0013 * Math.sin(z * 0.77) + 0.0016 * Math.cos(z * 0.42) + 0.009 * join
}

export function coupeModels(common: Common, env: T.Texture, mirror?: T.Texture) {
  const drops = beads()
  const badge = new Map<string, T.Texture>()
  const badges = ['7390', '4143', '6102', '5298']
  // GLB vertices are shared, never cloned or deformed per vehicle. The
  // instance hierarchy supplies pose, independent brakes and steering.
  return (color: number, detail = false, ghost = false, id = 0, type: CarId = 'volna') => {
    const spec = cars[type]
    const model = coachbuild(type, detail)
    const wheel = detail ? 'Full' : 'Light'
    const plate = type + id
    if (!badge.has(plate)) {
      const small = type === 'briz'
      const number = badges[(id + (small ? 1 : 0)) % badges.length]
      badge.set(plate, detailing((small ? 'MR ' : 'KS ') + number, small ? 'MICA R' : 'KESTREL S'))
    }
    const material = paint(common, env, drops, badge.get(plate)!, color)
    const change = (look: Appearance) => {
      const { color, finish, rim } = look
      material.uniforms.lacquer.value.copy(rgb(color))
      material.uniforms.clearcoat.value = coats[finish]
      material.uniforms.wheelTint.value.copy(rgb(wheelColors[rim]))
    }
    if (ghost) {
      material.transparent = true
      material.depthWrite = false
      material.forceSinglePass = true
      material.uniforms.ghost.value = 1
    }
    const glass = new T.ShaderMaterial({
      uniforms: material.uniforms,
      vertexShader: material.vertexShader,
      fragmentShader: material.fragmentShader,
      side: T.DoubleSide,
    })
    glass.transparent = true
    glass.forceSinglePass = true
    glass.depthWrite = false
    const root = new T.Group(),
      chassis = new T.Group()
    root.name = spec.name
    const body = new T.Mesh(model.chassis, material)
    body.name = 'Coachwork'
    const glazing = new T.Mesh(model.windows, glass)
    glazing.name = 'Glass'
    glazing.renderOrder = 3
    const lenses = new T.Mesh(model.optics, material)
    lenses.name = 'Lights'
    const inside = ghost ? null : interior(common, detail, type, mirror)
    const wiper = new T.Mesh(component('Wiper'), material)
    wiper.name = 'Wiper'
    const hinge = new T.Group()
    if (type === 'briz') {
      hinge.position.set(-0.208, 0.876, -0.902)
      hinge.rotation.x = 0.841
      hinge.scale.setScalar(0.928)
    } else {
      hinge.position.set(-0.225, 0.849, -0.973)
      hinge.rotation.x = 1.004
    }
    hinge.add(wiper)
    if (detail) chassis.add(hinge)
    const nose = new T.Mesh(model.hood, material)
    nose.visible = false
    root.add(chassis)
    chassis.add(body, lenses, glazing)
    if (inside) chassis.add(inside.root)
    if (detail) chassis.add(nose)
    const wheels: T.Group[] = []
    for (const z of [-spec.wheelbase / 2, spec.wheelbase / 2])
      for (const k of [-1, 1]) {
        const pivot = new T.Group(),
          spin = new T.Group()
        const shoe = new T.Mesh(component(wheel + 'Caliper'), material)
        const tyres = new T.Mesh(component(wheel + 'Tyre'), material),
          alloy = new T.Mesh(component(wheel + 'Rim'), material),
          discs = new T.Mesh(component(wheel + 'Rotor'), material)
        shoe.name = 'Calliper'
        tyres.name = 'Tyre'
        alloy.name = 'Alloy wheel'
        discs.name = 'Brake disc'
        spin.add(tyres, alloy, discs)
        pivot.add(spin, shoe)
        pivot.scale.setScalar(spec.tyre / TYRE)
        pivot.scale.x *= k
        pivot.position.set((k * spec.track) / 2, spec.tyre, z)
        root.add(pivot)
        wheels.push(pivot)
      }
    const lamps = new Lights()
    for (const k of [-1, 1]) {
      for (const x of [0.358, 0.465, 0.59, 0.71, 0.8])
        lamps.add(V(x * k, 0.791, 2.246 - 0.16 * x ** 3), 0xff2008, 0.55, 0.28)
      lamps.add(V(0.639 * k, 0.802, 2.216), 0xff1207, 1.5, 0.29)
      lamps.add(V(0.607 * k, type === 'briz' ? 0.653 : 0.611, -2.217), 0xc6e7ff, 1.42, 0.65)
    }
    const glow = lamps.build(common)
    if (type === 'briz') glow.scale.set(0.924, 0.983, 0.905)
    if (!ghost) chassis.add(glow)
    const update = (p: Pose, c: Car | undefined, lit: boolean, firstPerson = false) => {
      root.position.set(p.x, elevation(p.s) + 0.003, -p.y)
      const steep = Math.atan(grade(p.s) * Math.cos(p.h - road(p.s).h))
      root.rotation.set(steep, -p.h, 0, 'YXZ')
      chassis.rotation.set(p.pitch, 0, p.roll)
      chassis.position.y = bodyLift(p.s)
      body.visible = glazing.visible = lenses.visible = glow.visible = !firstPerson
      nose.visible = firstPerson
      hinge.visible = !firstPerson
      const sweep = clamp((common.uTime.value % 1.16) / 0.92)
      wiper.rotation.z =
        0.062 +
        (1 - Math.cos(sweep * TAU)) *
          0.913 *
          (1 - roof(wrap(p.s, LENGTH))) *
          (1 - material.uniforms.dry.value)
      if (inside) {
        inside.root.visible = !firstPerson
        if (detail) inside.update(c, firstPerson)
      }
      wheels.forEach((w, i) => {
        w.visible = !firstPerson
        w.rotation.y = i < 2 ? -(c?.steerAngle || 0) : 0
        w.children[0].rotation.x = -p.spin
      })
      material.uniforms.brake.value = lit ? 1 : 0
      material.uniforms.ownS.value = p.s
      material.uniforms.indoors.value = roof(wrap(p.s, LENGTH))
      glow.material.uniforms.intensity.value = lit ? 1.68 : 0.73
    }
    return { root, body, glow, material, glazing, inside, change, wheels, update, type }
  }
}

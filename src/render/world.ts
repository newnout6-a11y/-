import * as T from 'three'
import { commonUniforms, sky } from './atmosphere'
import { Studio } from './studio'
import { Rig } from './camera'
import { harbour } from './harbour'
import { asphalt } from './asphalt'
import { coupeModels } from './coupe'
import { interpolate } from '../physics/vehicle'
import { replay } from '../simulation/ghost'
import type { Race } from '../simulation/race'
import { elevation, LENGTH, roof } from '../simulation/track'
import { wrap } from '../math'
import { V } from './geometry'
import type { Entry } from '../simulation/entry'
import type { CarId } from '../physics/cars'
type Vehicle = ReturnType<ReturnType<typeof coupeModels>>
import { rainfall, Spray } from './weather'
import { Optics } from './optics'

export class World {
  renderer: T.WebGLRenderer
  rig = new Rig()
  scene = new T.Scene()
  common = commonUniforms()
  reflection = new T.WebGLRenderTarget(640, 360)
  cube = new T.WebGLCubeRenderTarget(128)
  probe = new T.CubeCamera(0.2, 360, this.cube)
  reflected = new T.PerspectiveCamera()
  city = harbour(this.common)
  surface = asphalt(this.common, this.reflection.texture)
  rear = new T.WebGLRenderTarget(448, 120)
  rearCamera = new T.PerspectiveCamera(25, 3.75, 0.15, 400)
  mirrorUpdates = 0
  private lastRear = -1
  garage = coupeModels(this.common, this.cube.texture, this.rear.texture)
  vehicles: Vehicle[] = []
  private lineup?: Entry[]
  private pool = new Map<string, Vehicle>()
  private shadows = new Map<CarId, Vehicle>()
  ghost!: Vehicle
  private assemble(race: Race) {
    this.lineup = race.entries
    for (const v of this.vehicles) this.scene.remove(v.root)
    for (const t of this.surface.traffic) t.w = -1
    this.vehicles = race.entries.map((entry, i) => {
      const own = i === race.player
      const type = entry.setup.car
      const id = type + '-' + i + '-' + own
      if (!this.pool.has(id)) this.pool.set(id, this.garage(entry.look.color, own, false, i, type))
      const v = this.pool.get(id)!
      v.change(entry.look)
      this.scene.add(v.root)
      return v
    })
    if (this.ghost) this.scene.remove(this.ghost.root)
    const kind = race.me.setup.car
    if (!this.shadows.has(kind)) this.shadows.set(kind, this.garage(0x45defa, false, true, 0, kind))
    this.ghost = this.shadows.get(kind)!
    this.scene.add(this.ghost.root)
    this.surface.uniforms.heroIndex.value = race.player
    this.city.sprint.visible = this.surface.uniforms.sprint.value = race.mode === 'sprint'
    this.rebuild = true
  }
  spray = new Spray(this.common)
  rain = rainfall(this.common)
  optics = new Optics(this.common)
  time = 0
  frame = 0
  aspect = 1
  scale = 1
  quality = 2
  private rebuild = true
  private face = 0
  private stage?: Studio
  private inStudio = false
  private studioDirty = true

  /** The entry screen and the garage share a physical studio. The selected
   * vehicle is moved between scenes, never duplicated. Optical and shadow
   * targets are reused as the session cuts to the wet event grid. */
  private cover(race: Race, dt: number) {
    const stage = (this.stage ??= new Studio(this.common))
    const r = this.renderer
    const eye = this.rig.camera
    const u = this.common
    const car = this.vehicles[race.player]
    const w = r.domElement.width, h = r.domElement.height
    const compact = this.aspect <= 1
    const travel = this.rig.settings.reduced ? 0 : Math.sin(this.time * .148)
    const distance = (compact ? 8.8 : 7.25) + travel * .083
    const yaw = -2.373 + travel * .056
    const aspect = this.aspect
    const width = compact ? .91 : Math.min(.62,1.3 / aspect)
    eye.clearViewOffset()
    eye.aspect = aspect
    eye.fov = (360/Math.PI) * Math.atan(2.44 / (distance * aspect * width))
    eye.position.set(Math.sin(yaw)*distance,1.116+.072*travel, Math.cos(yaw)*distance)
    eye.lookAt(0, .79, 0)
    eye.setViewOffset(w,h,compact?0:-w*.189,-h*(compact ? .052 : .046),w,h)
    eye.updateProjectionMatrix()
    eye.updateMatrixWorld()
    u.uHead.value.set(0,0,-1)
    u.uFocus.value.set(0,0,0)
    u.uRoof.value = 0
    u.uHero.value = .52
    stage.setCar(car.type)
    stage.resize(w,h)
    if (!this.inStudio || this.studioDirty) {
      stage.prepareProbe()
      this.probe.position.set(0,1.12,0)
      this.probe.update(r,stage.scene)
      this.studioDirty = false
    }
    this.inStudio = true
    this.rebuild = true
    stage.carrier.add(car.root)
    car.root.visible = true
    car.material.uniforms.dry.value = 1
    car.glow.material.uniforms.viewportH.value = h
    car.update({x:0,y:0,s:0,h:0,pitch:0,roll:0,spin:0}, undefined, false)
    stage.reflect(r,eye,this.quality>0)
    r.setRenderTarget(this.optics.main)
    r.render(stage.scene,eye)
    this.optics.windshield(null,eye)
    this.optics.render(r,race,'cover',0,dt,true)
    this.scene.add(car.root)
    car.material.uniforms.dry.value = 0
  }

  reset(continueCover = false) {
    this.spray.clear()
    this.rebuild = true
    this.rig.reset()
    this.lastRear = -1
    if (!continueCover) this.optics.reset()
  }

  constructor(canvas: HTMLCanvasElement) {
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    }))
    r.info.autoReset = false
    this.scene.add(sky(this.common), this.city.group, this.surface.roadGroup, this.rain, this.spray.root)
    this.resize()
  }
  resize() {
    this.aspect = innerWidth / innerHeight
    const px = Math.min(devicePixelRatio, 1920 / innerWidth, 1200 / innerHeight) * this.scale
    const w = Math.round(innerWidth * px),
      h = Math.round(innerHeight * px)
    this.renderer.setSize(w, h, false)
    this.optics.resize(w, h, this.quality)
    this.studioDirty = true
    const factor = [0.25, 0.37, 0.56][this.quality]
    this.reflection.setSize(Math.max(1, Math.round(w * factor)), Math.max(1, Math.round(h * factor)))
    const mirrorSize = [256, 352, 480][this.quality]
    this.rear.setSize(mirrorSize, Math.round(mirrorSize / 3.75))
    this.rebuild = true
  }

  draw(race: Race, alpha: number, dt: number) {
    if (this.lineup !== race.entries) this.assemble(race)
    const self = race.player
    this.time += dt
    this.frame++
    const r = this.renderer
    r.info.reset()
    const camera = this.rig.camera
    const cars = race.cars.map((c) => {
      const pose = interpolate(c.prev, c, race.phase === 'finish' ? 1 : alpha)
      return race.visual?.(c.id, pose) ?? pose
    })
    const p = cars[self]
    this.rig.update(race, p, dt, this.time, this.aspect)
    const u = this.common
    u.uTime.value = this.time
    u.uRoof.value = roof(wrap(p.s, LENGTH))
    u.uFocus.value.set(p.x, elevation(p.s), -p.y)
    u.uHead.value.set(Math.sin(p.h), 0, -Math.cos(p.h))
    u.uSpeed.value = race.me.speed
    u.uHero.value = this.rig.hero
    u.uQuality.value = [0.18, 0.57, 1][this.quality]
    if (race.phase === 'menu') return this.cover(race,dt)
    this.inStudio = false
    this.city.cull(camera.position, this.quality)
    this.surface.roadGroup.visible = this.ghost.root.visible = false
    this.rain.visible = this.spray.root.visible = false
    for (const v of this.vehicles) v.root.visible = false
    this.probe.position.copy(u.uFocus.value).y += 1.5
    this.city.lightSize(128)
    if (this.rebuild) {
      this.probe.update(r, this.scene)
    } else if (race.phase === 'racing' && this.frame % (this.quality === 2 ? 1 : 3) === 0) {
      this.probe.updateMatrixWorld()
      const face = this.face++ % 6
      r.setRenderTarget(this.cube, face)
      r.render(this.scene, this.probe.children[face] as T.PerspectiveCamera)
    }
    this.vehicles.forEach((v, i) => {
      const traffic = this.surface.traffic[i]
      const show =
        i === self ||
        (this.rig.hero < 0.58 &&
          !race.standings[i].dnf &&
          (!race.network || race.standings[i].finish === null))
      if (!show) {
        traffic.w = -1
        return
      }
      const pose = cars[i]
      const brake = race.cars[i].braking || race.phase !== 'racing'
      v.update(pose, race.cars[i], brake, i === self && this.rig.cockpit)
      v.root.visible = true
      traffic.set(pose.x, -pose.y, pose.h, brake ? 1.22 : 0.52)
    })
    const g =
      race.best && race.mode === 'trial' && race.phase === 'racing'
        ? replay(race.best, race.lapTime, race.me.spec.tyre)
        : null
    if (g && Math.hypot(g.x - p.x, g.y - p.y) > 2.4) {
      this.ghost.root.visible = true
      this.ghost.update(g, undefined, false)
    }
    if (this.quality > 0 || this.frame % 2 === 0 || this.rebuild) {
      const mirror = this.reflected
      mirror.copy(camera)
      const dir = camera.getWorldDirection(V())
      dir.y = -dir.y
      mirror.position.y = 2 * elevation(p.s) - camera.position.y
      mirror.lookAt(mirror.position.clone().add(dir))
      if (mirror.view?.enabled) {
        mirror.view.offsetY *= -1
        mirror.updateProjectionMatrix()
      }
      this.lightSize(this.reflection.height)
      r.setRenderTarget(this.reflection)
      r.render(this.scene, mirror)
    }
    this.rebuild = false
    this.surface.roadGroup.visible = true
    if (
      this.rig.cabin &&
      (this.lastRear < 0 || this.time - this.lastRear >= 1 / [17, 23, 32][this.quality])
    ) {
      const rear = this.rearCamera
      const x = Math.sin(p.h),
        z = Math.cos(p.h)
      rear.position.set(p.x - x * 0.62, elevation(p.s) + 1.222, -p.y + z * 0.62)
      rear.lookAt(p.x - x * 28, elevation(p.s - 28) + 0.16, -p.y + z * 28)
      this.lightSize(this.rear.height)
      this.vehicles[self].root.visible = false
      r.setRenderTarget(this.rear)
      r.render(this.scene, rear)
      this.vehicles[self].root.visible = true
      this.lastRear = this.time
      this.mirrorUpdates++
    }
    this.rain.visible = true
    this.rain.geometry.setDrawRange(0, [4000, 7100, 10200][this.quality])
    this.spray.root.visible = race.phase === 'racing'
    if (this.spray.root.visible) this.spray.update(race, dt, this.quality, r.domElement.height)
    this.lightSize(r.domElement.height)
    r.setRenderTarget(this.optics.main)
    r.render(this.scene, camera)
    const view = this.rig.hero > 0.34 ? 'cover' : this.rig.cockpit ? 'glass' : 'chase'
    const inside = this.vehicles[self].inside
    this.optics.windshield(this.rig.cabin && inside ? inside.root : null, camera)
    this.optics.render(r, race, view, this.spray.wake, dt)
    // Render the driver's actual interior with its world transformation after
    // all weather/optical passes. Neither rain nor spray can touch the gauges.
    if (this.rig.cabin && inside) {
      inside.root.visible = true
      r.autoClear = false
      r.clearDepth()
      r.render(inside.root, camera)
      r.autoClear = true
      inside.root.visible = false
    }
  }
  private lightSize(h: number) {
    this.city.lightSize(h)
    for (const car of this.vehicles) car.glow.material.uniforms.viewportH.value = h
  }
}

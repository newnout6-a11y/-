import * as T from 'three'
import { clamp } from '../math'
import type { Settings } from '../ui/storage'
import type { Appearance } from '../simulation/entry'
import type { CarId } from '../physics/cars'
import { commonUniforms } from './atmosphere'
import { coupeModels } from './coupe'
import { seat } from './camera'
import { Studio } from './studio'
import { V } from './geometry'
import { Budget } from './quality'

const rest = { x: 0, y: 0, h: 0, s: 0, spin: 0, pitch: 0, roll: 0 }
type Model = ReturnType<ReturnType<typeof coupeModels>>
export class Showroom {
  private readonly common = commonUniforms()
  private readonly bay = new Studio(this.common)
  private readonly scene = this.bay.scene
  private readonly eye = new T.PerspectiveCamera(32, 1, 0.048, 170)
  private readonly env = new T.WebGLCubeRenderTarget(256)
  private readonly mirror = new T.WebGLRenderTarget(432, 114)
  private readonly probe = new T.CubeCamera(0.18, 135, this.env)
  private readonly rear = new T.PerspectiveCamera(28, 3.79, 0.07, 146)
  private readonly build = coupeModels(this.common, this.env.texture, this.mirror.texture)
  private readonly cars = new Map<CarId, Model>()
  private readonly budget = new Budget()
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private readonly canvas: HTMLCanvasElement
  private readonly settings: Settings
  private readonly renderer: T.WebGLRenderer
  private model!: Model
  private lastMirror = -1
  private then = 0
  private azimuth = -1.803
  private pitch = 0.119
  private zoom = 1
  private target = -1.803
  private head = 0
  private tilt = 0
  private dirty = true
  private returning = false
  inside = false
  private photo = false
  private resizePending = false
  private capture?: (image: Blob | null) => void
  photoMode(enabled: boolean) {
    this.photo = enabled
    this.resizePending = true
  }
  /** Snapshot the next complete frame without keeping a duplicate WebGL buffer. */
  snapshot() {
    return new Promise<Blob | null>(resolve => {
      if (!this.photo || this.capture || this.renderer.getContext().isContextLost()) resolve(null)
      else this.capture = resolve
    })
  }

  constructor(canvas: HTMLCanvasElement, settings: Settings, look: Appearance) {
    this.canvas = canvas
    this.settings = settings
    this.budget.choose(settings.quality)
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.common.uHero.value = 2
    this.common.uHead.value.set(0, 0, -1)
    this.probe.position.set(0, 1.12, 0)
    this.rear.position.set(0, 1.22, 0.64)
    this.rear.lookAt(0, 0.1, 26)
    this.bind()
    this.choose(settings.car, look)
    this.resize()
    window.addEventListener('resize', () => this.resize())
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.dirty = true
    })
    canvas.addEventListener('webglcontextrestored', () => {
      this.resize()
      this.dirty = true
    })
    // Both shells, the room and all GPU targets belong to this single context.
    // Leaving the document tears them down together. BFCache resumes the same loop.
    window.addEventListener('pagehide', (e) => {
      if (!e.persisted) {
        this.renderer.setAnimationLoop(null)
        this.renderer.dispose()
        this.renderer.forceContextLoss()
      }
    })
    this.renderer.setAnimationLoop((t) => this.draw(t))
  }
  private resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight
    // The interactive image can adapt. Stills keep device resolution up to 2048 x 1280.
    const scale = (this.photo ? 1 : this.budget.scale) * Math.min(devicePixelRatio, 2048 / w, 1280 / h)
    this.renderer.setSize(Math.round(w * scale), Math.round(h * scale), false)
    this.bay.resize(this.canvas.width, this.canvas.height)
  }
  choose(car: CarId, look: Appearance) {
    if (this.model) this.bay.carrier.remove(this.model.root)
    let model = this.cars.get(car)
    if (!model) {
      model = this.build(look.color, true, false, 0, car)
      model.material.uniforms.dry.value = 1
      this.cars.set(car, model)
    }
    this.model = model
    this.bay.carrier.add(this.model.root)
    this.bay.setCar(car)
    this.appearance(look)
    this.lastMirror = -1
  }
  appearance(look: Appearance) {
    this.model.change(look)
  }
  view(kind: 'front' | 'rear' | 'side' | 'inside' | 'orbit') {
    this.inside = kind === 'inside'
    this.head = this.tilt = 0
    if (this.inside || kind === 'orbit') return
    const target = kind === 'front' ? -Math.PI : kind === 'rear' ? 0 : -Math.PI / 2
    this.target = this.azimuth + Math.atan2(Math.sin(target - this.azimuth), Math.cos(target - this.azimuth))
    this.returning = true
    this.zoom = 1
    this.pitch = kind === 'side' ? 0.077 : 0.124
  }
  private adjust(scale: number) {
    if (!this.inside) this.zoom = clamp(this.zoom * scale, 0.52, 1.31)
  }
  private bind() {
    const points = this.pointers,
      canvas = this.canvas
    const distance = () => {
      const [u, v] = [...points.values()]
      return Math.max(5, Math.hypot(u.x - v.x, u.y - v.y))
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || points.size >= 2) return
      canvas.setPointerCapture(e.pointerId)
      points.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.returning = false
    })
    canvas.addEventListener('pointermove', (e) => {
      const p = points.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y
      const gap = points.size === 2 ? distance() : 0
      p.x = e.clientX
      p.y = e.clientY
      if (gap) {
        this.adjust(gap / distance())
        return
      }
      if (this.inside) {
        this.head = clamp(this.head + dx * 0.004, -1.28, 1.28)
        this.tilt = clamp(this.tilt + dy * 0.004, -0.31, 0.27)
      } else {
        this.azimuth -= dx * 0.008
        this.pitch = clamp(this.pitch + dy * 0.005, 0.02, 0.85)
      }
    })
    for (const key of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(key, (e) => points.delete((e as PointerEvent).pointerId))
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.adjust(Math.exp(clamp(e.deltaY * 0.001, -0.22, 0.22)))
      },
      { passive: false },
    )
    canvas.addEventListener('keydown', (e) => {
      if (!['ArrowRight', 'ArrowLeft', 'Equal', 'Minus'].includes(e.code)) return
      e.preventDefault()
      if (e.code.startsWith('Arrow')) {
        this.returning = false
        this.azimuth += e.code === 'ArrowLeft' ? -0.16 : 0.16
      } else this.adjust(e.code === 'Equal' ? 0.92 : 1.08)
    })
  }
  private camera(dt: number) {
    const cam = this.eye
    cam.clearViewOffset()
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight,
      aspect = w / h
    cam.aspect = aspect
    if (this.inside) {
      cam.fov = this.settings.fov
      cam.position.copy(seat(this.settings))
      if (this.model.type === 'briz') cam.position.multiply(V(0.922, 1.016, 0.936))
      cam.position.y += 0.003
      cam.rotation.set(-0.153 + this.tilt, this.head, 0, 'YXZ')
    } else {
      if (this.returning)
        this.azimuth += (this.target - this.azimuth) * (this.settings.reduced ? 1 : 1 - Math.exp(-10 * dt))
      const portrait = aspect < 1.02 || this.photo
      const r = 6.39 * this.zoom
      const c = Math.cos(this.pitch)
      cam.position.set(
        r * c * Math.sin(this.azimuth),
        0.74 + r * Math.sin(this.pitch),
        r * c * Math.cos(this.azimuth),
      )
      cam.lookAt(0, 0.72, 0)
      // Frame the car rather than moving the whole scene into the side controls.
      const half = Math.atan(2.73 / (6.39 * aspect * (this.photo ? 0.83 : portrait ? 0.91 : 0.595)))
      cam.fov = clamp((half * 360) / Math.PI, 27.5, 96)
      cam.setViewOffset(w, h, portrait ? 0 : w * 0.123, -h * (portrait ? 0.005 : 0.054), w, h)
    }
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
  private draw(now: number) {
    if (document.hidden || this.renderer.getContext().isContextLost()) return
    const dt = Math.min(0.12, (now - this.then) / 1000)
    this.then = now
    // setSize clears the canvas. Schedule this before the draw to avoid a black frame.
    if (this.resizePending || (!this.photo && this.budget.observe(dt, true))) {
      this.resizePending = false
      this.resize()
    }
    const model = this.model,
      r = this.renderer
    const t = (this.common.uTime.value += dt)
    this.camera(dt)
    model.root.visible = false
    if (this.dirty) {
      this.bay.prepareProbe()
      this.probe.update(r, this.scene)
      this.dirty = false
    }
    if (this.inside && (this.lastMirror < 0 || t - this.lastMirror > 0.05)) {
      r.setRenderTarget(this.mirror)
      r.render(this.scene, this.rear)
      r.setRenderTarget(null)
      this.lastMirror = t
    }
    model.root.visible = true
    model.glow.material.uniforms.viewportH.value = this.canvas.height
    model.update(rest, undefined, false, this.inside)
    this.bay.reflect(r, this.eye, !this.inside && (this.photo || this.budget.quality > 0))
    r.render(this.scene, this.eye)
    if (this.inside && model.inside) {
      model.inside.root.visible = true
      r.autoClear = false
      r.clearDepth()
      r.render(model.inside.root, this.eye)
      r.autoClear = true
    }
    if (this.capture) {
      this.canvas.toBlob(this.capture, 'image/png')
      this.capture = undefined
    }
    if (this.canvas.dataset.diagnostic) {
      this.canvas.dataset.report = JSON.stringify({
        car: model.type,
        inside: this.inside,
        photo: this.photo,
        orbit: this.azimuth,
        zoom: this.zoom,
        position: this.eye.position.toArray(),
        memory: r.info.memory,
        calls: r.info.render.calls,
        fps: this.budget.fps,
        width: this.canvas.width,
        height: this.canvas.height,
      })
    }
  }
}

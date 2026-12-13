import R from '@dimforge/rapier2d-compat'
import { Sound } from './audio'
import { Budget } from './render/quality'
import { World } from './render/world'
import { Race, Stepper } from './simulation/race'
import { Driver } from './simulation/driver'
import { HUD } from './ui/hud'
import { get } from './ui/instruments'
import { Saves, storage } from './ui/storage'
import { clamp } from './math'
import { ENTRY, EXIT, HAIRPIN, LENGTH } from './simulation/track'

async function run() {
  const canvas = get<HTMLCanvasElement>('world')
  if (!canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })) {
    get('boot').textContent = 'Нужен WebGL 2. Откройте игру в Chrome или Edge с аппаратным ускорением.'
    return
  }
  await R.init()
  const query = new URLSearchParams(location.search)
  const diagnostics = query.get('check')
  const auto = diagnostics === 'pilot'
  const rate = auto ? clamp(Number(query.get('rate')) || 1, 1, 12) : 1
  const pace = auto ? clamp(Number(query.get('pace')) || 1, 0.76, 1.1) : 1
  const saves = new Saves(storage(), !!diagnostics)
  const settings = saves.read(matchMedia('(prefers-reduced-motion: reduce)').matches)
  const race = new Race(),
    stepper = new Stepper(),
    audio = new Sound(),
    budget = new Budget()
  race.best = saves.readGhost()
  race.onBest = (g) => saves.saveGhost(g)
  const world = new World(canvas)
  const apply = () => {
    world.scale = budget.scale
    world.quality = budget.quality
    world.resize()
  }
  let lastTime = performance.now(),
    redraw = true,
    contextLost = false
  const quality = () => {
    budget.choose(settings.quality)
    apply()
    redraw = true
  }
  if (settings.quality !== 'auto') quality()
  let pilot = new Driver(race.me, pace)
  const hud = new HUD(race, world, settings, audio, saves, {
    reset(mode, phase) {
      race.reset(mode, phase)
      stepper.reset()
      pilot = new Driver(race.me, pace)
      world.reset(phase === 'intro')
      budget.reset()
      lastTime = performance.now()
      redraw = true
    },
    quality,
    clock() {
      lastTime = performance.now()
      stepper.reset()
      redraw = true
    },
  })

  function size() {
    world.resize()
    redraw = true
  }
  window.addEventListener('resize', size)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    contextLost = true
    if (race.active) {
      race.pause(true)
      audio.pause(true)
      hud.input.clear()
    }
    get('boot').hidden = false
    get('boot').textContent = 'Восстанавливаем изображение…'
  })
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
    size()
  })
  const report = document.createElement('output')
  if (diagnostics) {
    report.id = 'telemetry'
    report.hidden = true
    document.body.append(report)
    const gl = world.renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    report.dataset.renderer = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER)
    report.dataset.track = JSON.stringify({ LENGTH, ENTRY, EXIT, HAIRPIN })
  }

  function draw(now: number) {
    const dt = Math.max(0, (now - lastTime) * 0.001)
    lastTime = now
    if (!document.hidden && !contextLost && (redraw || !race.paused)) {
      const realDt = clamp(dt, 0, 0.14)
      const driving = race.phase === 'racing' && !race.paused
      const delta = race.paused ? 0 : Math.min(0.25, realDt * (driving ? rate : 1))
      if (race.active && !race.paused) hud.input.poll(now)
      let hit = 0
      const alpha = stepper.frame(
        delta,
        (at) => {
          const command =
            auto && race.phase === 'racing' ? pilot.control(race.me, race.cars) : hud.input.sample(at)
          race.step(command)
          hit = Math.max(hit, race.me.hit)
        },
        now,
      )
      hud.update()
      world.draw(race, alpha, delta)
      audio.update(race, settings, hud.progress, world.optics.pane.stroke, world.spray.wake, hit)
      redraw = false
      if (!race.paused && budget.observe(dt, race.phase === 'racing' || race.phase === 'menu')) apply()
      if (settings.fps && budget.fps) {
        const str = Math.round(budget.fps) + ' FPS  ·  ' + canvas.width + ' × ' + canvas.height
        if (get('performance').textContent !== str) get('performance').textContent = str
      }
      if (!get('boot').hidden) get('boot').hidden = true
    }
    if (diagnostics) {
      report.textContent = JSON.stringify({
        t: race.time,
        s: race.me.s,
        d: race.me.on.d,
        h: race.me.h,
        x: race.me.x,
        y: race.me.y,
        u: race.me.lateral,
        forward: race.me.forward,
        yaw: race.me.yawRate,
        steer: race.me.steerAngle,
        throttle: race.me.throttle,
        brake: race.me.braking,
        gear: race.me.gear,
        rpm: race.me.rpm,
        wall: race.me.wall,
        invalid: race.progress.invalid,
        frontSlip: race.me.frontSlip,
        rearSlip: race.me.rearSlip,
        wet: race.me.wet,
        controls: hud.input.controls,
        v: race.me.speed,
        lap: race.progress.laps.length,
        times: race.progress.laps,
        rank: race.order().indexOf(race.me) + 1,
        phase: race.phase,
        paused: race.paused,
        keys: [...hud.input.keys],
        fingers: hud.input.fingers.size,
        view: world.optics.pane.view,
        camera: world.rig.back ? 'back' : world.rig.view,
        eye: world.rig.camera.position.toArray(),
        mirror: world.mirrorUpdates,
        wheel: world.vehicles[0].inside?.ring.rotation.z,
        seat: [settings.seatDepth, settings.seatHeight, settings.fov],
        drops: world.optics.pane.drops.length,
        blade: world.optics.pane.wiper.a,
        ghost: world.ghost.root.visible,
        record: race.best?.time,
        fps: budget.fps,
        width: canvas.width,
        height: canvas.height,
        quality: budget.quality,
        audio: audio.context?.state,
        level: audio.level(),
        hit: race.me.hit,
        calls: world.renderer.info.render.calls,
        triangles: world.renderer.info.render.triangles,
        opponents: race.cars.slice(1).map((c) => [c.s, c.on.d, c.braking]),
        wake: world.spray.wake,
      })
    }
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
}
run().catch((error) => {
  get('boot').textContent = 'Не удалось запустить игру. Обновите страницу или откройте её в Chrome или Edge.'
  console.error(error)
})

import { preloadStudio } from './render/studio'
import { preloadCarModels } from './render/coupe'
import { loadQuay } from './render/quay'
import R from '@dimforge/rapier2d-compat'
import { Sound } from './audio'
import type { Client, GameBridge } from './net/client'
import { Prediction } from './net/prediction'
import { Budget } from './render/quality'
import { World } from './render/world'
import { changePage, inRace, requestMode } from './ui/navigation'
import { isMode } from './simulation/events'
import { Race, Stepper } from './simulation/race'
import { Driver } from './simulation/driver'
import { HUD } from './ui/hud'
import { get } from './ui/instruments'
import { Saves, storage } from './ui/storage'
import { clamp } from './math'
import { ENTRY, EXIT, HAIRPIN, LENGTH } from './simulation/track'

export async function run(client?: Client): Promise<GameBridge | undefined> {
  const canvas = get<HTMLCanvasElement>('world')
  if (!canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })) {
    get('boot').textContent = 'WebGL 2 is required. Enable hardware acceleration in Chrome or Edge.'
    return
  }
  await Promise.all([R.init(), preloadCarModels(), loadQuay(), preloadStudio()])
  const query = new URLSearchParams(location.search)
  const diagnostics = query.get('check')
  const auto = !client && diagnostics === 'pilot'
  const rate = auto ? clamp(Number(query.get('rate')) || 1, 1, 12) : 1
  const pace = auto ? clamp(Number(query.get('pace')) || 1, 0.76, 1.1) : 1
  const saves = new Saves(storage(), !!diagnostics)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const fromGarage = query.get('test')
  const testDrive = !client && requestMode() === 'practice' && isMode(fromGarage)
  const settings = saves.read(reduced, testDrive ? fromGarage : requestMode())
  if (testDrive) settings.mode = 'practice'
  let runID = ''
  const race = new Race(),
    stepper = new Stepper(),
    audio = new Sound(),
    budget = new Budget()
  race.testing = testDrive
  const select = (mode = settings.mode, phase: 'menu' | 'intro' | 'racing' = 'menu') => {
    if (mode !== settings.mode) Object.assign(settings, saves.read(reduced, mode, settings.car))
    race.mounted = saves.entry(settings)
    race.difficulty = settings.difficulty
    race.reset(mode, phase)
    race.best = saves.readGhost(mode, settings.car)
    race.previousBest = race.best?.time ?? saves.book(mode, settings.car).best
    if (phase !== 'menu') {
      if (!race.testing) saves.remember(mode)
      runID = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
    }
  }
  select()
  race.onBest = (g) => saves.saveGhost(g, race.mode, race.me.setup.car)
  race.onLap = (p) =>
    saves.lap(race.mode, race.me.setup.car, p, runID, race.cars.length > 1 && race.order()[0] === race.me)
  const world = new World(canvas)
  const prediction = client ? new Prediction(race, (m) => client.send(m)) : undefined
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
    client,
    clear(reset = false) {
      prediction?.clear(reset)
    },
    reset(mode, phase) {
      if (client) return
      const changed = mode !== settings.mode
      select(mode, phase)
      if (changed) quality()
      changePage(mode, phase === 'menu')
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

  if (!client)
    window.addEventListener('popstate', () => {
      if (hud.dialog) get<HTMLDialogElement>('panel').close()
      if (inRace() && isMode(history.state?.play)) hud.start(false, history.state.play)
      else hud.menu()
    })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && race.phase === 'menu') location.reload()
  })
  if (!client && inRace() && query.get('start') === '1') {
    hud.start(false, settings.mode, true)
    // Autoplay rules on a fresh document may defer the engine until the first gesture.
    const wake = () => {
      if (race.active && !race.paused && !audio.context) audio.start()
    }
    window.addEventListener('pointerdown', wake, { once: true })
    window.addEventListener('keydown', wake, { once: true })
  }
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
      prediction?.clear()
      audio.pause(true)
      hud.input.clear()
    }
    get('boot').hidden = false
    get('boot').textContent = 'Restoring graphics…'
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
    if (client && !client.playing) {
      requestAnimationFrame(draw)
      return
    }
    if (!document.hidden && !contextLost && (redraw || !race.paused || client)) {
      const realDt = clamp(dt, 0, 0.14)
      const driving = race.phase === 'racing' && !race.paused
      const delta = race.paused && !client ? 0 : Math.min(0.25, realDt * (driving ? rate : 1))
      if (race.active && !race.paused && (!client || document.hasFocus())) hud.input.poll(now)
      let hit = 0
      const alpha = stepper.frame(
        delta,
        (at) => {
          const command =
            auto && race.phase === 'racing' ? pilot.control(race.me, race.cars) : hud.input.sample(at)
          if (prediction) {
            prediction.tick(command)
          } else race.step(command)
          hit = Math.max(hit, race.me.hit)
        },
        now,
      )
      hud.update()
      // Resizing clears the drawing buffer. Reallocate before drawing, never before swap.
      if (!race.paused && budget.observe(dt, race.phase === 'racing' || race.phase === 'menu')) apply()
      world.draw(race, alpha, delta)
      audio.update(race, settings, hud.progress, world.optics.pane.stroke, world.spray.wake, hit)
      redraw = false
      if (settings.fps && budget.fps) {
        const str = Math.round(budget.fps) + ' FPS  ·  ' + canvas.width + ' × ' + canvas.height
        if (get('performance').textContent !== str) get('performance').textContent = str
      }
      if (!get('boot').hidden) get('boot').hidden = true
    }
    if (diagnostics) {
      report.textContent = JSON.stringify({
        t: race.time,
        net: prediction ? { ...prediction.report(), rtt: client?.rtt } : undefined,
        mode: race.mode,
        player: race.player,
        car: race.me.setup.car,
        look: race.entries[race.player].look,
        setup: race.me.setup,
        test: race.testing,
        next: race.progress.next,
        sectors: race.progress.sectors,
        valid: race.progress.valid,
        clean: race.progress.clean,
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
        wheel: world.vehicles[race.player]?.inside?.ring.rotation.z,
        seat: [settings.seatDepth, settings.seatHeight, settings.fov],
        drops: world.optics.pane.drops.length,
        blade: world.optics.pane.wiper.a,
        ghost: world.ghost?.root.visible,
        record: race.best?.time ?? null,
        fps: budget.fps,
        width: canvas.width,
        height: canvas.height,
        quality: budget.quality,
        audio: audio.context?.state,
        level: audio.level(),
        hit: race.me.hit,
        calls: world.renderer.info.render.calls,
        triangles: world.renderer.info.render.triangles,
        opponents: race.cars.filter((c) => c !== race.me).map((c) => [c.s, c.on.d, c.braking]),
        wake: world.spray.wake,
      })
    }
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
  if (!client || !prediction) return
  // Prepare the shared renderer before a player is allowed to mark ready.
  world.draw(race, 0, 0)
  let registered = 0
  return {
    start(room, seat, sequence) {
      const entries = room.roster.map((p) => p.entry)
      const selected = entries[seat]
      Object.assign(settings, saves.read(reduced, room.mode, selected.setup.car, true), selected.setup)
      const attempt = room.code + '-' + room.round + '-' + seat
      const same = runID === attempt
      runID = attempt
      race.reset(room.mode, 'countdown', entries, seat)
      if (!same) registered = 0
      race.previousBest = saves.book(room.mode, selected.setup.car, true).best
      prediction.restart(room.round, sequence)
      stepper.reset()
      lastTime = performance.now()
      world.reset()
      quality()
      hud.beginOnline()
      redraw = true
    },
    update(f) {
      if (!prediction.accept(f)) return
      while (registered < race.progress.laps.length) {
        saves.lap(
          race.mode,
          race.me.setup.car,
          race.progress,
          runID,
          f.order[0] === race.player,
          true,
          registered++,
        )
      }
      if (f.phase === 'finish' && hud.dialog) get<HTMLDialogElement>('panel').close()
      redraw = true
    },
    lost() {
      hud.input.clear()
      prediction.connected = false
      prediction.clear()
    },
    enable() {
      if (!race.paused && audio.context?.state !== 'running') void audio.enable()
    },
  }
}
if (document.body.dataset.page !== 'online')
  void run().catch((error) => {
    get('boot').textContent =
      'Could not start the game. Reload or try Chrome or Edge.'
    console.error(error)
  })

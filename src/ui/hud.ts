import type { Client } from '../net/client'
import { steeringDefaults } from '../physics/cars'
import { clamp } from '../math'
import { type Mode, type Race } from '../simulation/race'
import { countLabel, events, lengthLabel, nextMode, route } from '../simulation/events'
import { inRace, link, localLinks } from './navigation'
import { results } from './results'
import type { Sound } from '../audio'
import type { World } from '../render/world'
import { H } from '../render/pane'
import { Input } from './input'
import { Instruments, get } from './instruments'
import { icon, mountIcons } from './icons'
import { clock, type Saves, type Settings } from './storage'
import layout from './layout.html?raw'
import wordmark from './wordmark.svg?inline'
import './style.css'
import './identity.css'

type Actions = {
  client?: Client
  clear: (reset?: boolean) => void
  reset: (mode: Mode, phase: 'menu' | 'intro' | 'racing') => void
  quality: () => void
  clock: () => void
}
export class HUD {
  readonly input = new Input()
  private gauges: Instruments
  private panel: HTMLDialogElement
  private race: Race
  private world: World
  private settings: Settings
  private sound: Sound
  private saves: Saves
  private call: Actions
  private dragId = -1
  private travel = 0
  private offset = 0
  private moved = false
  private launchFrom = 0
  private message = 0
  private last = ''
  private issued = false
  progress = 0
  get dialog() {
    return this.panel.open
  }

  constructor(r: Race, world: World, settings: Settings, sound: Sound, saves: Saves, actions: Actions) {
    this.race = r
    this.world = world
    this.settings = settings
    this.sound = sound
    this.saves = saves
    this.call = actions
    get('ui').innerHTML = layout
    mountIcons()
    get<HTMLImageElement>('wordmark').src = wordmark
    this.panel = get<HTMLDialogElement>('panel')
    this.gauges = new Instruments()
    localLinks()
    this.buttons()
    this.slider()
    this.options()
    this.sync()
    this.input.bind(
      (code) => {
        if (!this.call.client || this.call.client.playing) this.command(code)
      },
      () => r.active && !r.paused,
      () => {
        this.release()
        if (this.call.client) {
          this.call.clear()
          return
        }
        if (r.active) this.pause(true)
      },
    )
    this.update()
  }
  beginOnline() {
    this.input.clear()
    this.last = ''
    this.world.rig.reset()
    this.sync()
    get('nextRace').hidden = true
    get('pauseScreen').querySelector('h2')!.textContent = 'Menu'
    get('pauseScreen').querySelector<HTMLElement>('[data-act=restart]')!.hidden = true
    get('finish').querySelector<HTMLElement>('[data-act=restart]')!.textContent = 'Rematch'
    for (const id of ['difficulty', 'steerProfile', 'sensitivity', 'stability', 'steerReset'])
      get<HTMLInputElement>(id).disabled = true
    for (const el of document.querySelectorAll<HTMLButtonElement>('[data-act="menu"]'))
      el.textContent = 'Leave room'
    if (this.sound.context) this.sound.pause(false)
    this.update()
  }
  private buttons() {
    for (const el of document.querySelectorAll<HTMLButtonElement>('[data-act]')) {
      el.addEventListener('click', () => {
        el.blur()
        switch (el.dataset.act) {
          case 'last':
            this.start(false, this.saves.last() ?? this.settings.mode)
            break
          case 'next':
            this.start(false, nextMode(this.race.mode))
            break
          case 'audio':
            this.mute()
            break
          case 'settings':
            this.open(true)
            break
          case 'help':
            this.open(false)
            break
          case 'fullscreen':
            void this.fullscreen()
            break
          case 'pause':
            this.pause(true)
            break
          case 'resume':
            this.pause(false)
            break
          case 'restart':
            this.start(true)
            break
          case 'close':
            this.panel.close()
            break
          case 'menu':
            this.menu()
            break
          case 'camera':
            this.camera()
            break
          case 'reset':
            this.input.clear()
            this.call.clock()
            if (this.call.client) this.call.clear(true)
            else this.race.returnToRoad()
            break
        }
      })
    }
    document.addEventListener('fullscreenchange', () => {
      for (const btn of document.querySelectorAll<HTMLElement>('.fullscreen')) {
        btn.innerHTML = icon(document.fullscreenElement ? 'shrink' : 'fullscreen')
        btn.setAttribute(
          'aria-label',
          document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen',
        )
      }
    })
    if (!document.fullscreenEnabled)
      document.querySelectorAll<HTMLElement>('.fullscreen').forEach((el) => (el.hidden = true))
    this.panel.addEventListener('click', (e) => {
      if (e.target !== this.panel) return
      const b = this.panel.getBoundingClientRect()
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
        this.panel.close()
    })
    this.panel.addEventListener('close', () => this.focus())
  }

  private options() {
    const s = this.settings
    const checkbox = (id: string, value: boolean, action: (x: boolean) => void) => {
      const el = get<HTMLInputElement>(id)
      el.checked = value
      el.addEventListener('change', () => {
        action(el.checked)
        this.sync()
      })
    }
    const range = (id: string, value: number, action: (x: number) => void) => {
      const el = get<HTMLInputElement>(id)
      el.value = String(Math.round(value * 100))
      el.addEventListener('input', () => {
        action(Number(el.value) / 100)
        this.sync()
      })
    }
    const select = (id: string, value: string, action: (x: string) => void) => {
      const el = get<HTMLSelectElement>(id)
      el.value = value
      el.addEventListener('change', () => {
        action(el.value)
        this.sync()
      })
    }
    select('steerProfile', s.profile, (x) => (s.profile = x === 'sport' ? 'sport' : 'standard'))
    range('sensitivity', s.sensitivity, (x) => (s.sensitivity = x))
    range('stability', s.stability, (x) => (s.stability = x))
    get('steerReset').addEventListener('click', () => {
      Object.assign(s, steeringDefaults())
      this.sync()
    })
    checkbox('reduced', s.reduced, (x) => (s.reduced = x))
    checkbox('fps', s.fps, (x) => (s.fps = x))
    checkbox('soundEnabled', !s.mute, (x) => {
      s.mute = !x
      if (x) {
        if (s.volume === 0) s.volume = 0.48
        void this.sound.enable()
      }
    })
    range('volume', s.volume, (x) => {
      s.volume = x
      s.mute = !x
      void this.sound.enable()
    })
    range('density', s.density, (x) => {
      s.density = x
      this.world.optics.pane.density = x
      this.world.optics.pane.reset(this.world.optics.pane.view, this.world.aspect, !this.race.active)
    })
    select('camSelect', s.camera, (x) => {
      s.camera = x as Settings['camera']
    })
    for (const key of ['distance', 'shake', 'seatDepth', 'seatHeight', 'fov'] as const) {
      range(key, s[key], (v) => {
        s[key] = v
      })
    }
    select('difficulty', String(s.difficulty), (x) => (s.difficulty = Number(x)))
    select('quality', s.quality, (x) => {
      s.quality = x as Settings['quality']
      this.call.quality()
    })
  }

  private focus() {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }
  private sync() {
    const s = this.settings
    if (!this.race.testing && (!this.call.client || this.race.network)) this.saves.save(s, this.race.network)
    this.race.difficulty = s.difficulty
    const { profile, sensitivity, stability } = s
    Object.assign(this.race.setup, { profile, sensitivity, stability })
    get<HTMLSelectElement>('steerProfile').value = s.profile
    for (const k of ['sensitivity', 'stability'] as const) {
      const n = Math.round(100 * s[k])
      get<HTMLInputElement>(k).value = String(n)
      get(k + 'Value').textContent = n + '%'
    }
    get<HTMLSelectElement>('difficulty').value = String(s.difficulty)
    get<HTMLSelectElement>('quality').value = s.quality
    for (const key of ['distance', 'shake', 'seatDepth', 'seatHeight', 'fov', 'density'] as const)
      get<HTMLInputElement>(key).value = String(s[key] * 100)
    for (const key of ['fps', 'reduced'] as const) get<HTMLInputElement>(key).checked = s[key]
    this.world.rig.settings = s
    this.world.optics.pane.density = s.density
    const trial = s.mode === 'trial'
    get('eventType').textContent = trial && this.race.best ? 'Ghost run' : events[s.mode].name
    get('venue').textContent = route(s.mode).name
    get('coverCar').textContent = this.race.me.spec.name
    get('heldVenue').textContent = this.race.course.name
    const action = ({ race: 'Start race', sprint: 'Start sprint', trial: 'Start time trial', practice: 'Start practice' })[s.mode]
    get('launchText').textContent = action
    get('ignite').setAttribute('aria-label', action)
    get('length').textContent = lengthLabel(s.mode)
    get('eventCount').textContent = countLabel(s.mode)
    get('eventIcon').innerHTML = icon(trial ? 'timer' : 'flag')
    get('noSession').hidden = !inRace() || this.race.phase !== 'menu'
    const last = this.saves.last()
    get('resumeLast').hidden = !last || inRace()
    if (last) get('resumeLast').textContent = 'Repeat · ' + events[last].name
    const audio = get('audio')
    audio.innerHTML = icon(s.mute ? 'muted' : 'sound')
    audio.setAttribute('aria-label', s.mute ? 'Unmute' : 'Mute')
    get<HTMLInputElement>('soundEnabled').checked = !s.mute
    get<HTMLSelectElement>('camSelect').value = s.camera
    get<HTMLInputElement>('volume').value = String(Math.round(s.volume * 100))
    get('performance').hidden = !s.fps
    get('record').hidden = !this.race.best
    get('best').textContent = clock(this.race.best?.time ?? null)
    if (this.saves.failed && !this.issued) {
      this.issued = true
      this.toast('Saving is unavailable in this browser')
    }
  }
  private mute() {
    const s = this.settings
    s.mute = !s.mute
    if (!s.mute) {
      if (s.volume === 0) s.volume = 0.48
      void this.sound.enable()
    }
    this.sync()
  }
  private camera() {
    const order: Settings['camera'][] = ['behind', 'hood', 'cabin']
    this.settings.camera = order[(order.indexOf(this.settings.camera) + 1) % order.length]
    this.world.rig.reset()
    this.sync()
  }
  private async fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      this.toast('Fullscreen unavailable')
    }
  }
  private toast(text: string) {
    get('message').textContent = text
    get('message').hidden = false
    clearTimeout(this.message)
    this.message = window.setTimeout(() => (get('message').hidden = true), 2800)
  }
  private open(settings: boolean) {
    get('dialogTitle').textContent = settings ? 'Settings' : 'Controls'
    get('controls').hidden = settings
    get('settings').hidden = !settings
    get<HTMLSelectElement>('difficulty').disabled =
      !!this.call.client || this.race.active || events[this.settings.mode].drivers === 1
    this.panel.showModal()
  }
  private command(code: string) {
    const r = this.race
    if (this.panel.open) {
      if (code === 'Escape') this.panel.close()
      return
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      if (r.paused) this.pause(false)
      else if (!r.active) this.start(r.phase === 'finish')
    }
    if (code === 'KeyM') this.mute()
    if (code === 'KeyF') void this.fullscreen()
    if (code === 'KeyC' && r.active) this.camera()
    if (code === 'KeyR' && r.phase === 'racing' && !r.paused) {
      this.input.clear()
      this.call.clock()
      if (this.call.client) this.call.clear(true)
      else r.returnToRoad()
    }
    if (code === 'Escape') {
      if (r.active) this.pause(!r.paused)
      else if (r.phase === 'finish') this.menu()
    }
    if (r.phase === 'menu' || r.paused) {
      if (code === 'KeyH') this.open(false)
      if (code === 'KeyO') this.open(true)
    }
  }
  private pause(value: boolean) {
    this.input.clear()
    if (value) this.call.clear()
    document.querySelectorAll('.held').forEach((el) => el.classList.remove('held'))
    this.call.clock()
    this.race.pause(value)
    this.sound.pause(value)
    this.focus()
    this.update()
  }
  menu() {
    if (this.call.client) {
      this.call.client.leave()
      return
    }
    if (this.race.testing) {
      location.assign(link('/'))
      return
    }
    this.input.clear()
    this.sound.pause(false)
    this.call.reset(this.settings.mode, 'menu')
    this.sync()
    this.focus()
    this.update()
  }
  start(repeat = false, mode = this.settings.mode, deferAudio = false) {
    if (this.call.client) {
      if (this.race.phase === 'finish') this.call.client.readyUp()
      return
    }
    this.input.clear()
    this.launchFrom = this.progress
    this.travel = get('ignite').clientWidth - get('thumb').offsetWidth - 10
    this.release()
    this.focus()
    if (!deferAudio || navigator.userActivation?.isActive) {
      this.sound.pause(false)
      this.sound.start()
    }
    this.call.reset(mode, repeat ? 'racing' : 'intro')
    this.sync()
    this.update()
  }

  private slider() {
    const btn = get<HTMLButtonElement>('ignite')
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.dragId >= 0) return
      btn.setPointerCapture(e.pointerId)
      this.dragId = e.pointerId
      this.offset = e.clientX
      this.travel = btn.clientWidth - get('thumb').offsetWidth - 10
      this.moved = false
      this.world.optics.pressed = 1
      void this.sound.enable()
    })
    btn.addEventListener('pointermove', (e) => {
      if (this.dragId !== e.pointerId) return
      const d = e.clientX - this.offset
      if (Math.abs(d) > 6) this.moved = true
      this.progress = clamp(d / this.travel)
      this.paintSlider()
    })
    btn.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.dragId) return
      const start = !this.moved || this.progress >= 0.75
      if (start) this.start()
      else this.release()
    })
    const cancel = (e: PointerEvent) => {
      if (this.dragId === e.pointerId) this.release()
    }
    btn.addEventListener('pointercancel', cancel)
    btn.addEventListener('lostpointercapture', cancel)
    btn.addEventListener('click', (e) => {
      if (e.detail === 0 && this.race.phase === 'menu') this.start()
    })
    this.paintSlider()
  }
  private release() {
    this.dragId = -1
    this.progress = 0
    this.world.optics.pressed = 0
    this.paintSlider()
  }
  private paintSlider() {
    const btn = get('ignite')
    btn.style.setProperty('--progress', String(this.progress))
    btn.style.setProperty('--travel', this.progress * this.travel + 'px')
    btn.style.setProperty('--bulge', this.dragId >= 0 ? '1.086' : '1')
  }
  update() {
    const r = this.race
    const signature = r.phase + String(r.paused)
    if (signature !== this.last) {
      this.last = signature
      get('menu').hidden = r.phase !== 'menu' && r.phase !== 'intro'
      get('menu').style.opacity = r.phase === 'intro' ? '0' : '1'
      get('menu').inert = r.phase !== 'menu'
      get('pauseScreen').hidden = !r.paused
      get('finish').hidden = r.phase !== 'finish'
      if (r.phase === 'finish') {
        results(r)
        if (r.network) this.input.clear()
        this.sync()
      }
      document.body.dataset.view = r.paused ? 'paused' : r.phase
    }
    if (r.phase === 'intro' && r.phaseTime < 0.4) {
      this.progress = 1 - (1 - this.launchFrom) * Math.pow(1 - clamp(r.phaseTime / 0.31), 3)
      this.world.optics.pressed = 1
      this.paintSlider()
    } else if (this.dragId < 0 && this.progress > 0) this.release()
    if (r.phase === 'menu' || (r.phase === 'intro' && r.phaseTime < 0.35)) {
      const thumb = get('thumb').getBoundingClientRect()
      const x = thumb.left + thumb.width / 2
      const factor = H / innerHeight
      const scale = r.phase === 'intro' ? 1 - clamp((r.phaseTime - 0.2) / 0.15) : 1
      this.world.optics.lens.set(
        x * factor,
        (thumb.top + thumb.height / 2) * factor,
        (thumb.height / 2) * factor * scale,
        (x - this.progress * this.travel) * factor,
      )
    } else this.world.optics.lens.z = 0
    this.world.rig.back = r.active && !r.paused && this.input.lookingBack
    get('speedometer').hidden = this.settings.camera === 'cabin' && !this.world.rig.back
    this.gauges.update(r)
  }
}

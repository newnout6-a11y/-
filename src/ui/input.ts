import { clamp } from '../math'
import { neutral, type Controls } from '../physics/vehicle'

export const actions = ['Enter', 'NumpadEnter', 'Escape', 'KeyC', 'KeyR', 'KeyM', 'KeyF', 'KeyH', 'KeyO']
export const driving = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'KeyB',
]

// Gamepad "standard" binding. Rescale the remaining travel after removing stick drift.
export function padControls(pad?: Pick<Gamepad, 'axes' | 'buttons'> | null): Controls {
  const x = clamp(pad?.axes[0] || 0, -1, 1)
  return {
    steer: Math.sign(x) * clamp((Math.abs(x) - 0.075) / 0.925),
    gas: clamp(pad?.buttons[7]?.value || 0),
    brake: clamp(pad?.buttons[6]?.value || 0),
    hand: !!pad?.buttons[0]?.pressed,
  }
}
const stamp = (e: Event) => (e.timeStamp > 1e12 ? e.timeStamp - performance.timeOrigin : e.timeStamp)

export class Input {
  keys = new Set<string>()
  fingers = new Map<number, string>()
  private pressure = new Map<number, number>()
  private pad = neutral()
  private padBack = false
  private pending: { at: number; value: Controls }[] = []
  private sampled = neutral()
  private resetVisuals?: () => void

  clear() {
    this.keys.clear()
    this.fingers.clear()
    this.pressure.clear()
    this.pending.length = 0
    this.padBack = false
    this.pad = neutral()
    this.sampled = neutral()
    this.resetVisuals?.()
  }
  get lookingBack() {
    return this.keys.has('KeyB') || this.padBack || [...this.fingers.values()].includes('KeyB')
  }
  get controls(): Controls {
    let { gas, brake, hand, steer } = this.pad
    let left = false,
      right = false
    const down = (code: string, value = 1) => {
      switch (code) {
        case 'KeyW':
        case 'ArrowUp':
          gas = Math.max(gas, value)
          break
        case 'KeyS':
        case 'ArrowDown':
          brake = Math.max(brake, value)
          break
        case 'KeyA':
        case 'ArrowLeft':
          left = true
          break
        case 'KeyD':
        case 'ArrowRight':
          right = true
          break
        case 'Space':
          hand = true
          break
        case 'wheel':
          steer = value
          break
      }
    }
    this.keys.forEach((code) => down(code))
    this.fingers.forEach((code, id) => down(code, this.pressure.get(id)))
    return { gas, brake, steer: left || right ? Number(right) - Number(left) : steer, hand }
  }

  private change(at: number) {
    // Snapshot the merged axes at event dispatch. A release in the same RAF
    // cannot erase a press. Some devices report timestamps rounded to 1 ms.
    const last = this.pending.at(-1)
    this.pending.push({ at: Math.max(at, last?.at ?? 0), value: this.controls })
  }
  key(code: string, pressed: boolean, at: number) {
    if (this.keys.has(code) === pressed) return
    if (pressed) this.keys.add(code)
    else this.keys.delete(code)
    this.change(at)
  }
  pointer(id: number, code: string | null, value: number, at: number) {
    if (code) {
      this.fingers.set(id, code)
      this.pressure.set(id, clamp(value, code === 'wheel' ? -1 : 0, 1))
    } else {
      if (!this.fingers.delete(id)) return
      this.pressure.delete(id)
    }
    this.change(at)
  }
  poll(at: number) {
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(
      (p) => p?.connected && p.mapping === 'standard',
    )
    const next = padControls(pad)
    this.padBack = !!pad?.buttons[3]?.pressed
    if (
      this.pad.steer !== next.steer ||
      this.pad.hand !== next.hand ||
      this.pad.gas !== next.gas ||
      this.pad.brake !== next.brake
    ) {
      this.pad = next
      this.change(at)
    }
  }
  sample(at: number): Controls {
    while (this.pending.length && this.pending[0].at <= at + 1e-6) this.sampled = this.pending.shift()!.value
    return this.sampled
  }

  bind(action: (code: string) => void, allowDriving: () => boolean, blur: () => void) {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (
        (e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLSelectElement ||
          e.target instanceof HTMLTextAreaElement) &&
        e.code !== 'Escape'
      )
        return
      if (
        !allowDriving() &&
        (e.code === 'Enter' || e.code === 'Space') &&
        (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)
      )
        return
      if (driving.includes(e.code) && allowDriving()) {
        e.preventDefault()
        if (!e.repeat) this.key(e.code, true, stamp(e))
      }
      if (actions.includes(e.code) && !e.repeat) {
        e.preventDefault()
        action(e.code)
      }
    })
    window.addEventListener('keyup', (e) => this.key(e.code, false, stamp(e)))
    const lose = () => {
      this.clear()
      blur()
    }
    window.addEventListener('blur', lose)
    window.addEventListener('pagehide', lose)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) lose()
    })
    const buttons = document.querySelectorAll<HTMLButtonElement>('[data-control]')
    this.resetVisuals = () =>
      buttons.forEach((b) => {
        b.classList.remove('held')
        b.style.removeProperty('--axis')
      })
    for (const el of buttons) {
      const code = el.dataset.control!
      const move = (e: PointerEvent) => {
        if (this.fingers.get(e.pointerId) !== code) return
        const b = el.getBoundingClientRect()
        // Centre of each pedal means full pressure. Slide down to feather it.
        const value =
          code === 'wheel'
            ? clamp((e.clientX - b.left - b.width / 2) / (b.width * 0.43), -1, 1)
            : code === 'KeyW' || code === 'KeyS'
              ? clamp(((b.bottom - e.clientY) * 2.1) / b.height)
              : 1
        this.pointer(e.pointerId, code, value, stamp(e))
        el.style.setProperty('--axis', String(value))
      }
      el.addEventListener('pointerdown', (e) => {
        if (!allowDriving() || (code === 'wheel' && [...this.fingers.values()].includes(code))) return
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
        this.fingers.set(e.pointerId, code)
        el.classList.add('held')
        move(e)
      })
      el.addEventListener('pointermove', move)
      const release = (e: PointerEvent) => {
        this.pointer(e.pointerId, null, 0, stamp(e))
        if (![...this.fingers.values()].includes(code)) {
          el.classList.remove('held')
          el.style.removeProperty('--axis')
        }
      }
      el.addEventListener('pointerup', release)
      el.addEventListener('pointercancel', release)
      el.addEventListener('lostpointercapture', release)
      el.addEventListener('contextmenu', (e) => e.preventDefault())
    }
  }
}

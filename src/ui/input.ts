import { clamp } from '../math'
import type { Controls } from '../physics/vehicle'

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
]

export class Input {
  keys = new Set<string>()
  fingers = new Map<number, string>()
  clear() {
    this.keys.clear()
    this.fingers.clear()
  }
  get controls(): Controls {
    let gas = 0,
      brake = 0,
      left = 0,
      right = 0,
      hand = false
    const down = (code: string) => {
      switch (code) {
        case 'KeyW':
        case 'ArrowUp':
          gas = 1
          break
        case 'KeyS':
        case 'ArrowDown':
          brake = 1
          break
        case 'KeyA':
        case 'ArrowLeft':
          left = 1
          break
        case 'KeyD':
        case 'ArrowRight':
          right = 1
          break
        case 'Space':
          hand = true
      }
    }
    this.keys.forEach(down)
    this.fingers.forEach(down)
    return { gas, brake, steer: clamp(right - left, -1, 1), hand }
  }
  bind(action: (code: string) => void, allowDriving: () => boolean, blur: () => void) {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
        if (e.code !== 'Escape') return
      }
      if (
        !allowDriving() &&
        (e.code === 'Enter' || e.code === 'Space') &&
        e.target instanceof HTMLButtonElement
      )
        return
      if (driving.includes(e.code) && allowDriving()) {
        e.preventDefault()
        if (!e.repeat) this.keys.add(e.code)
      }
      if (actions.includes(e.code) && !e.repeat) {
        e.preventDefault()
        action(e.code)
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    const lose = () => {
      this.clear()
      blur()
    }
    window.addEventListener('blur', lose)
    window.addEventListener('pagehide', lose)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) lose()
    })
    for (const el of document.querySelectorAll<HTMLButtonElement>('[data-control]')) {
      el.addEventListener('pointerdown', (e) => {
        if (!allowDriving()) return
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
        this.fingers.set(e.pointerId, el.dataset.control!)
        el.classList.add('held')
      })
      const release = (e: PointerEvent) => {
        this.fingers.delete(e.pointerId)
        if (!Array.from(this.fingers.values()).includes(el.dataset.control!)) el.classList.remove('held')
      }
      el.addEventListener('pointerup', release)
      el.addEventListener('pointercancel', release)
      el.addEventListener('lostpointercapture', release)
      el.addEventListener('contextmenu', (e) => e.preventDefault())
    }
  }
}

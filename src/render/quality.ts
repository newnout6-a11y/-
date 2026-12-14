import type { Settings } from '../ui/storage'

export class Budget {
  quality = 2
  scale = 1
  fps = 0
  private samples = 0
  private duration = 0
  private slow = 0
  private steady = 0
  private mode: Settings['quality'] = 'auto'

  choose(mode: Settings['quality']) {
    this.mode = mode
    this.quality = mode === 'low' ? 0 : 2
    this.scale = mode === 'low' ? 0.74 : 1
    this.reset()
  }
  reset() {
    this.slow = this.steady = this.samples = this.duration = 0
  }

  observe(dt: number, playing: boolean) {
    if (dt <= 0 || !Number.isFinite(dt)) return false
    // Count repeated long frames. A single tab switch can only consume
    // a fraction of a measurement window, never pin the budget at maximum.
    dt = Math.min(dt, 0.45)
    this.duration += dt
    this.samples++
    if (this.duration < 1.04) return false
    this.fps = this.samples / this.duration
    this.duration = this.samples = 0
    if (this.mode !== 'auto' || !playing) return false
    this.slow = this.fps < 54 ? this.slow + 1 : 0
    this.steady = this.fps > 58.7 ? this.steady + 1 : 0
    if (this.slow >= 2) {
      this.slow = 0
      if (this.quality > 0) this.quality--
      else if (this.scale > 0.62) this.scale = Math.max(0.62, this.scale - 0.095)
      else return false
      return true
    }
    if (this.steady >= 11) {
      this.steady = 0
      if (this.scale < 1) this.scale = Math.min(1, this.scale + 0.095)
      else if (this.quality < 2) this.quality++
      else return false
      return true
    }
    return false
  }
}

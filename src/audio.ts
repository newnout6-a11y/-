import { MAX_CARS } from './simulation/entry'
import { clamp, randomStream } from './math'
import { inTunnel, bridgeJoint } from './simulation/track'
import type { Race } from './simulation/race'
import type { Settings } from './ui/storage'

function connect<T extends AudioNode>(source: T, ...chain: AudioNode[]): T {
  let node: AudioNode = source
  for (const next of chain) {
    node.connect(next)
    node = next
  }
  return source
}
function wave(c: AudioContext, at: AudioNode, kind: OscillatorType, volume: number) {
  const osc = c.createOscillator(),
    gain = c.createGain()
  osc.type = kind
  gain.gain.value = volume
  connect(osc, gain, at)
  osc.start()
  return osc
}

function noise(c: AudioContext, buffer: AudioBuffer, at: AudioNode, frequency: number, q: number) {
  const source = c.createBufferSource(),
    band = c.createBiquadFilter(),
    gain = c.createGain()
  source.buffer = buffer
  source.loop = true
  band.frequency.value = frequency
  band.type = 'bandpass'
  band.Q.value = q
  gain.gain.value = 0
  connect(source, band, gain, at)
  source.start(0, (frequency % 911) / 911)
  return { gain: gain.gain, freq: band.frequency }
}

function motor(c: AudioContext, at: AudioNode) {
  const gain = c.createGain(),
    band = c.createBiquadFilter(),
    pan = c.createStereoPanner()
  band.type = 'lowpass'
  band.Q.value = 1.6
  band.frequency.value = 430
  gain.gain.value = 0
  connect(band, gain, pan, at)
  const tones = [
    wave(c, band, 'sawtooth', 0.28),
    wave(c, band, 'triangle', 0.62),
    wave(c, band, 'square', 0.14),
    wave(c, band, 'sine', 0.23),
    wave(c, band, 'triangle', 0.12),
  ]
  const harmonics = [0.5, 1, 1.504, 2.009, 3.012]
  return (rpm: number, load: number, amp: number, balance: number) => {
    for (let i = 0; i < tones.length; i++)
      tones[i].frequency.setTargetAtTime((rpm / 20) * harmonics[i], c.currentTime, 0.026)
    band.frequency.setTargetAtTime(210 + rpm * (0.066 + 0.16 * load), c.currentTime, 0.036)
    gain.gain.setTargetAtTime(amp, c.currentTime, 0.031)
    pan.pan.setTargetAtTime(clamp(balance, -1, 1), c.currentTime, 0.047)
  }
}
function system(c: AudioContext) {
  const out = c.createGain(),
    mix = c.createGain(),
    limiter = c.createDynamicsCompressor()
  out.gain.value = 0
  limiter.threshold.value = -13
  limiter.knee.value = 13
  limiter.ratio.value = 5
  connect(mix, limiter, out, c.destination)
  const delay = c.createDelay(0.45),
    feedback = c.createGain(),
    muffle = c.createBiquadFilter(),
    send = c.createGain()
  delay.delayTime.value = 0.126
  feedback.gain.value = 0.43
  muffle.frequency.value = 1760
  send.gain.value = 0
  connect(mix, send, delay, muffle, feedback, delay)
  muffle.connect(limiter)
  const rand = randomStream(2531)
  const white = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
  const raw = white.getChannelData(0)
  for (let i = 0; i < raw.length; i++) raw[i] = rand() * 2 - 1
  const engines = Array.from({ length: MAX_CARS }, () => motor(c, mix))
  const wet = noise(c, white, mix, 3260, 0.89),
    wind = noise(c, white, mix, 941, 0.74)
  const grit = noise(c, white, mix, 174, 0.8),
    rub = noise(c, white, mix, 1140, 7)
  const blade = noise(c, white, mix, 770, 1.45),
    hit = noise(c, white, mix, 201, 0.75)
  return { mix, out, send, engines, wet, wind, grit, rub, blade, hit }
}
export class Sound {
  context?: AudioContext
  private nodes?: ReturnType<typeof system>
  private analyzer?: AnalyserNode
  private samples = new Float32Array(512)
  private launch = -10
  private scrape = 0
  private last = -1
  private lastJoint = -1
  failed = false
  private stopped = false
  level() {
    if (!this.context || !this.nodes || this.context.state !== 'running') return 0
    if (!this.analyzer) {
      this.analyzer = this.context.createAnalyser()
      this.analyzer.fftSize = this.samples.length
      this.nodes.out.connect(this.analyzer)
    }
    this.analyzer.getFloatTimeDomainData(this.samples)
    return Math.sqrt(this.samples.reduce((a, b) => a + b * b, 0) / this.samples.length)
  }
  async enable() {
    if (this.failed) return
    try {
      if (!this.context) {
        this.context = new AudioContext()
        this.nodes = system(this.context)
      }
      if (this.context.state === 'suspended' && !this.stopped) await this.context.resume()
    } catch {
      this.failed = true
    }
  }
  start() {
    this.enable()
    this.launch = this.context?.currentTime ?? -10
    this.last = -1
  }
  pause(value: boolean) {
    this.stopped = value
    const c = this.context
    if (!c) return
    if (value)
      void c.suspend().catch(() => {
        this.failed = true
      })
    else void this.enable()
  }
  private chime(f: number, seconds: number, volume = 0.175, offset = 0) {
    const c = this.context,
      nodes = this.nodes
    if (!c || !nodes) return
    const o = c.createOscillator(),
      g = c.createGain(),
      at = c.currentTime + offset
    o.frequency.value = f
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(volume, at + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
    connect(o, g, nodes.mix)
    o.start(at)
    o.stop(at + seconds + 0.01)
  }
  update(r: Race, settings: Settings, drag: number, blade: boolean, wake: number, impact: number) {
    const n = this.nodes,
      c = this.context
    if (!c || !n || this.stopped) return
    const t = c.currentTime
    const smooth = (p: AudioParam, value: number, time = 0.08) => p.setTargetAtTime(value, t, time)
    smooth(n.out.gain, settings.mute ? 0 : settings.volume, 0.028)
    const me = r.me,
      v = me.speed / 57
    const race = r.phase === 'racing',
      intro = r.phase === 'intro',
      menu = r.phase === 'menu',
      done = r.phase === 'finish'
    const cabin = settings.camera === 'cabin' && race
    const hood = settings.camera === 'hood' && race
    const motorOn = menu ? drag : done ? 0.23 : 1
    const launch = t - this.launch
    const rev = launch < 1.72 ? Math.sin((Math.PI * launch) / 1.72) * 3320 : 0
    const starting = intro ? 1240 + rev : menu ? 960 + drag * 4840 : 2970 + Math.cos(t * 8) * 260
    const indoor = race && inTunnel(me.s)
    const load = race ? me.throttle : menu ? drag : 0.54
    const rpm = done ? 1240 : race ? me.rpm : starting
    n.engines[r.player](
      rpm + Math.sin(t * 46) * 11,
      load,
      (0.157 + 0.18 * load) * (cabin ? 0.79 : hood ? 1.12 : 1) * motorOn * (me.shift > 0.002 ? 0.43 : 1),
      0,
    )
    for (let i = 0; i < n.engines.length; i++) {
      if (i === r.player) continue
      const car = r.cars[i]
      if (!car || menu || done || r.standings[i].dnf || r.standings[i].finish !== null) {
        n.engines[i](980, 0, 0, 0)
        continue
      }
      const dx = car.x - me.x,
        dy = car.y - me.y,
        dist = Math.hypot(dx, dy)
      const pan = (dx * Math.cos(me.h) - dy * Math.sin(me.h)) * 0.18
      const ahead = dx * Math.sin(me.h) + dy * Math.cos(me.h) > 0 ? 1 : -1
      const diff = clamp(((me.forward - car.forward) * ahead) / 343, -0.13, 0.13)
      n.engines[i](car.rpm * (1 + diff), car.throttle, (cabin ? 0.081 : 0.12) / (1 + (dist / 8) ** 2), pan)
    }
    smooth(n.send.gain, indoor ? 0.67 : 0)
    smooth(n.grit.gain, (0.061 + 0.21 * load) * motorOn + 0.093 * v)
    smooth(n.grit.freq, Math.max(45, rpm / 23))
    smooth(n.wind.gain, (cabin ? 0.42 : 1) * (0.028 + (race ? 0.22 * v * v : 0)))
    smooth(
      n.wet.gain,
      (cabin ? 0.61 : hood ? 1.18 : 1) *
        ((indoor ? 0.008 : 0.073) + (race ? v * (0.082 + 0.31 * me.wet) + wake * 0.15 : 0)),
    )
    smooth(n.wet.freq, indoor ? 960 : cabin ? 1460 + v * 638 : 2550 + v * 1530)
    smooth(n.rub.gain, race ? me.slip * 0.48 + me.scrub * 0.21 + Math.min(0.24, me.wall) * v : 0)
    smooth(n.rub.freq, 690 + me.slip * 361 + Math.sin(t * 46) * 32)
    const pulse = (p: AudioParam, level: number, secs: number) => {
      p.cancelScheduledValues(t)
      p.setValueAtTime(0.0001, t)
      p.exponentialRampToValueAtTime(level, t + 0.022)
      p.exponentialRampToValueAtTime(0.0001, t + secs)
    }
    const joint = bridgeJoint(me.s)
    if (joint !== this.lastJoint && joint >= 0 && race && me.speed > 2) {
      pulse(n.hit.gain, 0.054 + Math.min(0.16, 0.148 * v), 0.104)
      n.hit.freq.setValueAtTime(148, t)
      n.hit.freq.exponentialRampToValueAtTime(78, t + 0.071)
    }
    this.lastJoint = joint
    if (blade && race) {
      pulse(n.blade.gain, 0.185, 0.34)
      n.blade.freq.setValueAtTime(1230, t)
      n.blade.freq.exponentialRampToValueAtTime(430, t + 0.29)
    }
    if (impact > 0.1 && t - this.scrape > 0.18) {
      this.scrape = t
      n.hit.freq.setValueAtTime(214, t)
      pulse(n.hit.gain, 0.42 + impact * 0.86, 0.26)
    }
    const cue = r.phase === 'countdown' ? 3 - Math.floor(r.phaseTime) : race ? 0 : done ? -2 : -1
    if (cue !== this.last) {
      if (cue > 0) this.chime(610, 0.24)
      if (cue === 0 && r.time < 0.4) this.chime(1046, 0.63)
      if (cue === -2)
        for (const [i, f] of [392, 493.9, 587.3, 784].entries()) this.chime(f, 0.6, 0.105, 0.13 * i)
      this.last = cue
    }
  }
}

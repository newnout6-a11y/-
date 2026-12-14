import { clamp } from '../math'
import { courses, events } from '../simulation/events'
import { type Race } from '../simulation/race'
import { ghostTimeAt, replay } from '../simulation/ghost'
import { LENGTH, road, sector } from '../simulation/track'
import { clock } from './storage'

export function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id)! as T
}
const write = (id: string, text: string) => {
  const el = get(id)
  if (el.textContent !== text) el.textContent = text
}

const mat = (x: number, y: number) => [220 + (x - 251) * 0.36, 170 - (y - 223) * 0.36] as const

export class Instruments {
  private path = new Path2D()
  private sprint = new Path2D()
  private canvas = get<HTMLCanvasElement>('map')
  private context = this.canvas.getContext('2d')!
  private count = ''
  private lastMap = -1
  private driven = false

  constructor() {
    for (let i = 0; i <= 400; i++) {
      const p = road((LENGTH * i) / 400)
      this.path.lineTo(...mat(p.x, p.y))
    }
    this.path.closePath()
    const docks = courses.docks
    for (let i = 0; i <= 220; i++) {
      const p = road(docks.start + (docks.length * i) / 220)
      this.sprint.lineTo(...mat(p.x, p.y))
    }
    const dial = document.getElementById('dial')!
    for (let i = 0; i <= 40; i++) {
      const a = ((i * 6 - 120) * Math.PI) / 180
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
      const len = i % 5 === 0 ? 13 : 6
      line.setAttribute('x1', String(121 + Math.sin(a) * (94 - len)))
      line.setAttribute('y1', String(124 - Math.cos(a) * (94 - len)))
      line.setAttribute('x2', String(121 + Math.sin(a) * 94))
      line.setAttribute('y2', String(124 - Math.cos(a) * 94))
      line.setAttribute('stroke', i > 33 ? '#ff7038' : i % 5 === 0 ? '#f2f7fc' : '#e0edfe98')
      line.setAttribute('stroke-width', i % 5 === 0 ? '2.4' : '1.35')
      dial.append(line)
    }
  }
  private map(r: Race) {
    const ctx = this.context
    ctx.clearRect(0, 0, 440, 340)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 15
    ctx.strokeStyle = '#06111aa6'
    ctx.stroke(this.path)
    ctx.lineWidth = 7
    ctx.strokeStyle = '#dae9f4da'
    ctx.stroke(this.path)
    if (r.mode === 'sprint') {
      ctx.lineWidth = 10
      ctx.strokeStyle = '#ff7c38'
      ctx.stroke(this.sprint)
    }
    const end = road(r.course.start + r.course.length)
    const [fx, fy] = mat(end.x, end.y)
    ctx.fillStyle = '#fff'
    ctx.fillRect(fx - 12, fy, 24, 4)
    const dot = (x: number, y: number, color: string) => {
      ctx.beginPath()
      ctx.arc(...mat(x, y), 10.7, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = 3
      ctx.strokeStyle = '#17253b'
      ctx.stroke()
    }
    if (r.mode === 'trial' && r.best) {
      const g = replay(r.best, r.lapTime)
      if (g) dot(g.x, g.y, '#61ebff')
    }
    for (const c of r.cars)
      if (c !== r.me && !r.standings[c.id].dnf)
        dot(c.x, c.y, ['#f0eeee', '#81baff', '#ffce53', '#fb5364'][c.id])
    const p = r.me
    ctx.save()
    ctx.translate(...mat(p.x, p.y))
    ctx.rotate(p.h)
    ctx.beginPath()
    ctx.moveTo(0, -22)
    ctx.lineTo(16, 15)
    ctx.lineTo(0, 9)
    ctx.lineTo(-16, 15)
    ctx.closePath()
    ctx.strokeStyle = '#18222b'
    ctx.lineWidth = 8
    ctx.stroke()
    ctx.fillStyle = '#ff692e'
    ctx.fill()
    ctx.strokeStyle = '#ffe6d3'
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.restore()
  }
  private split(r: Race) {
    const label = get('split')
    if (!r.best || r.mode !== 'trial' || r.time < 0.2) {
      label.hidden = true
      return
    }
    const distance = r.me.s - r.progress.laps.length * LENGTH
    const target = ghostTimeAt(r.best, distance)
    label.hidden = target === null || distance < 0 || r.progress.wrongFor > 0.5
    if (label.hidden || target === null) return
    const delta = r.lapTime - target
    label.style.color = Math.abs(delta) < 0.005 ? '#fff' : delta < 0 ? '#7eefd7' : '#ff9b74'
    write(
      'split',
      (Math.abs(delta) < 0.005 ? '±' : delta > 0 ? '+' : '−') + Math.abs(delta).toFixed(2).replace('.', ','),
    )
  }
  update(r: Race) {
    const visible = r.phase === 'countdown' || r.phase === 'racing'
    get('race').hidden = !visible || r.paused
    if (!visible || r.paused) {
      this.lastMap = -1
      return
    }
    const c = r.me
    if (this.lastMap < 0 || Math.abs(this.lastMap - r.time) > 0.05) {
      this.map(r)
      this.split(r)
      this.lastMap = r.time
      write('rank', String(r.order().indexOf(c) + 1))
      write('sector', sector(c.s))
    }
    const sprint = r.mode === 'sprint'
    get('placebox').hidden = r.cars.length <= 1
    write('gridSize', ' / ' + r.cars.length)
    write('lapTag', sprint ? 'Ворота' : 'Круг')
    write(
      'lapLimit',
      sprint ? ' / ' + r.course.gates : r.mode === 'practice' ? ' / ∞' : ' / ' + events[r.mode].laps,
    )
    write('currentLabel', sprint ? 'Осталось' : 'Круг')
    write('speed', String(Math.round(c.speed * 3.6)))
    write('gear', c.gear < 0 ? 'R' : String(c.gear))
    const rev = document.getElementById('rev')!
    rev.style.strokeDasharray = clamp(c.rpm / 8200) * 100 + ' 100'
    get('revTouch').style.setProperty('--rpm', String(clamp(c.rpm / 8200)))
    rev.style.stroke = c.rpm > 7200 ? '#ff331b' : ''
    write('timer', clock(r.progress.finish ?? r.time))
    write(
      'lapClock',
      sprint ? Math.max(0, Math.ceil(r.course.start + r.course.length - c.s)) + ' м' : clock(r.lapTime),
    )
    write(
      'lap',
      String(
        sprint ? r.progress.next - 1 : Math.min(r.progress.laps.length + 1, r.progress.limit || Infinity),
      ),
    )
    const countdown = r.phase === 'countdown'
    const text = countdown ? String(3 - Math.floor(r.phaseTime)) : r.time < 0.82 ? 'Старт' : ''
    if (text !== this.count) {
      this.count = text
      const el = get('count')
      el.classList.toggle('go', !countdown)
      el.textContent = text
      el.style.animation = 'none'
      if (text) {
        void el.offsetHeight
        el.style.animation = 'pulse ' + (countdown ? '.98s' : '.79s') + ' ease-out both'
      }
    }
    if (r.time > 4) this.driven = true
    get('start-hint').hidden = this.driven || r.time > 2.65
    const notice =
      r.network && r.progress.finish !== null
        ? 'Финиш · Ждём соперников'
        : r.progress.wrongFor > 0.83
          ? 'Против хода  ·  R'
          : r.cooldown > 0.18
            ? 'Возврат на трассу'
            : r.progress.invalid
              ? sprint
                ? 'Без зачёта'
                : 'Круг без зачёта'
              : r.progress.laps.length > 0 && r.lapTime < 2.5
                ? 'Круг ' + r.progress.laps.length + '   ' + clock(r.progress.laps.at(-1)!)
                : ''
    get('notice').hidden = !notice
    write('notice', notice)
  }
}

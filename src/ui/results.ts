import { events, nextMode } from '../simulation/events'
import type { Race } from '../simulation/race'
import { get } from './instruments'
import { clock } from './storage'

const compact = (t: number) => (t < 60 ? t.toFixed(3).replace('.', ',') : clock(t))
function row(tag: string, content: string, cls = '') {
  const el = document.createElement(tag)
  el.className = cls
  el.textContent = content
  return el
}
export function results(r: Race) {
  const single = r.cars.length === 1
  const sprint = r.mode === 'sprint'
  const p = r.progress
  const rank = r.order().indexOf(r.me) + 1
  get('resultMode').textContent = (r.network ? 'По сети · ' : '') + events[r.mode].name
  get('finishTitle').textContent = p.dnf ? 'Сход' : !single && rank === 1 ? 'Победа' : 'Финиш'
  get('summary').textContent = single
    ? p.laps.length + ' круга завершены'
    : p.dnf
      ? 'Заезд завершён'
      : rank + '-е место из ' + r.cars.length
  get('total').textContent = clock(p.finish)
  get('fastest').textContent = clock(sprint ? r.previousBest : p.bestLap)
  get('bestTitle').textContent = sprint ? 'До старта' : 'Лучший круг'
  get('boardTitle').textContent = single ? 'Время по секторам' : 'Итоги гонки'
  const previous = r.previousBest
  const best = p.bestLap
  const diff = best === null || previous === null ? null : best - previous
  get('personal').textContent =
    best === null
      ? 'Нет зачётного времени'
      : diff === null
        ? 'Первая зачётная попытка'
        : (diff < -0.0005 ? 'Новый рекорд' : 'К рекорду') +
          '  ' +
          (Math.abs(diff) < 0.0005 ? '±' : diff < 0 ? '−' : '+') +
          Math.abs(diff).toFixed(3).replace('.', ',') +
          ' с'
  get('rows').replaceChildren()
  if (!single)
    r.order().forEach((c, i) => {
      const standing = r.standings[c.id]
      const gap = Math.max(1, Math.round(r.course.start + r.course.length * events[r.mode].laps - c.s))
      const el = row('div', '', 'row')
      const time = standing.dnf
        ? 'Сход'
        : standing.finish === null
          ? '−' + gap + ' м'
          : clock(standing.finish)
      el.append(
        row('b', String(i + 1).padStart(2, '0'), c === r.me ? 'mark' : ''),
        row('span', r.entries[c.id].name + (c === r.me && r.network ? ' · вы' : '')),
        row('span', time, 'digits'),
      )
      get('rows').append(el)
    })
  get('lapRows').replaceChildren()
  get('splits').hidden = !p.laps.length
  p.laps.forEach((time, i) => {
    const tr = row('tr', '', p.valid[i] ? (time === best ? 'best-lap' : '') : 'void-lap')
    tr.title = p.clean[i] ? 'Чисто' : p.valid[i] ? 'В зачёте' : 'Круг без зачёта'
    tr.append(row('td', String(i + 1).padStart(2, '0') + (p.valid[i] ? '' : ' ×')))
    for (const t of p.sectors[i]) tr.append(row('td', compact(t)))
    tr.append(row('td', clock(time)))
    get('lapRows').append(tr)
  })
  if (p.valid.includes(false)) get('personal').textContent += ' · × без зачёта'
  get('nextRace').textContent = 'Далее · ' + events[nextMode(r.mode)].name
}

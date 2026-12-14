import { events, nextMode } from '../simulation/events'
import type { Race } from '../simulation/race'
import { get } from './instruments'
import { clock } from './storage'

const compact = (t: number) => (t < 60 ? t.toFixed(3) : clock(t))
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
  get('resultMode').textContent = (r.network ? 'Multiplayer · ' : '') + events[r.mode].name
  get('finishTitle').textContent = p.dnf ? 'DNF' : !single && rank === 1 ? 'Victory' : 'Finish'
  get('summary').textContent = single
    ? p.laps.length + ' laps completed'
    : p.dnf
      ? 'Race complete'
      : 'Position ' + rank + ' of ' + r.cars.length
  get('total').textContent = clock(p.finish)
  get('fastest').textContent = clock(sprint ? r.previousBest : p.bestLap)
  get('bestTitle').textContent = sprint ? 'Previous best' : 'Best lap'
  get('boardTitle').textContent = single ? 'Sector times' : 'Standings'
  const previous = r.previousBest
  const best = p.bestLap
  const diff = best === null || previous === null ? null : best - previous
  get('personal').textContent =
    best === null
      ? 'No valid time'
      : diff === null
        ? 'First valid run'
        : (diff < -0.0005 ? 'Personal best' : 'To best') +
          '  ' +
          (Math.abs(diff) < 0.0005 ? '±' : diff < 0 ? '−' : '+') +
          Math.abs(diff).toFixed(3) +
          ' s'
  get('rows').replaceChildren()
  if (!single)
    r.order().forEach((c, i) => {
      const standing = r.standings[c.id]
      const gap = Math.max(1, Math.round(r.course.start + r.course.length * events[r.mode].laps - c.s))
      const el = row('div', '', 'row')
      const time = standing.dnf
        ? 'DNF'
        : standing.finish === null
          ? '−' + gap + ' m'
          : clock(standing.finish)
      el.append(
        row('b', String(i + 1).padStart(2, '0'), c === r.me ? 'mark' : ''),
        row('span', r.entries[c.id].name + (c === r.me && r.network ? ' · you' : '')),
        row('span', time, 'digits'),
      )
      get('rows').append(el)
    })
  get('lapRows').replaceChildren()
  get('splits').hidden = !p.laps.length
  p.laps.forEach((time, i) => {
    const tr = row('tr', '', p.valid[i] ? (time === best ? 'best-lap' : '') : 'void-lap')
    tr.title = p.clean[i] ? 'Clean' : p.valid[i] ? 'Valid' : 'Invalid lap'
    tr.append(row('td', String(i + 1).padStart(2, '0') + (p.valid[i] ? '' : ' ×')))
    for (const t of p.sectors[i]) tr.append(row('td', compact(t)))
    tr.append(row('td', clock(time)))
    get('lapRows').append(tr)
  })
  if (p.valid.includes(false)) get('personal').textContent += ' · × invalid'
  get('nextRace').textContent = 'Next · ' + events[nextMode(r.mode)].name
}

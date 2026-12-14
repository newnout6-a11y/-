import { cars } from '../physics/cars'
import { modes, events, lengthLabel, countLabel, route, type Mode } from '../simulation/events'
import { icon } from '../ui/icons'
import { clock } from '../ui/storage'
import { raceURL, requestMode } from '../ui/navigation'
import { activate, mount, saves, reduced, byId, two, saved } from './shared'
import { chart } from './chart'
import './events.css'

const initial = saves.read(reduced, requestMode())
const car = cars[initial.car]
mount(`<div class="event-stage">
 <section class="event-pick">
  <p class="kicker">Северный порт</p>
  <h1 class="display">Заезды</h1>
  <div class="event-list" aria-label="Режим">
    ${modes.map((m, i) => `<button data-event="${m}"><small class="digits">${two(i + 1)}</small><span>${events[m].name}</span>${icon('arrow')}</button>`).join('')}
  </div>
  <div class="event-bottom"><a class="current-car quiet" href="/garage/">${icon('garage')}${car.name}</a><a id="go" class="action">На старт ${icon('arrow')}</a></div>
 </section>
 <figure class="event-chart">
  <div id="mapBox"></div>
  <figcaption>
   <b id="routeName"></b>
   <div class="conditions">${icon('rain')} <span>Ливень · 04:17</span></div>
  </figcaption>
 </figure>
 <aside class="event-detail" aria-live="polite">
  <dl id="eventStats"></dl>
  <p id="routeInfo"></p>
 </aside>
</div>`)
function select(mode: Mode, save = true) {
  const current = saves.read(reduced, mode, initial.car),
    book = saves.book(mode, initial.car)
  if (save) {
    saves.save(current)
    saved()
  }
  activate(byId('app'), 'data-event', mode)
  byId('routeName').textContent = route(mode).name
  byId('mapBox').innerHTML = chart(mode)
  byId('routeInfo').textContent =
    mode === 'trial' && book.best
      ? 'Голубой призрак повторяет ваш лучший круг. Езда по стене лишает рекорда.'
      : events[mode].note
  const rows = [
    [mode === 'sprint' ? 'Дистанция' : 'Длина круга', lengthLabel(mode)],
    ['Формат', countLabel(mode)],
    [mode === 'sprint' ? 'Рекорд спринта' : 'Лучший круг', clock(book.best)],
  ]
  byId('eventStats').innerHTML = rows
    .map(([a, b]) => `<div><dt class="tiny">${a}</dt><dd class="digits">${b}</dd></div>`)
    .join('')
  byId<HTMLAnchorElement>('go').href = raceURL(mode, true)
  const u = new URL(location.href)
  u.searchParams.set('mode', mode)
  history.replaceState(null, '', u)
}
for (const el of document.querySelectorAll<HTMLButtonElement>('[data-event]'))
  el.onclick = () => select(el.dataset.event as Mode)
select(initial.mode, false)

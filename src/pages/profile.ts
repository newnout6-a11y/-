import { cars, PHYSICS } from '../physics/cars'
import { events } from '../simulation/events'
import { icon } from '../ui/icons'
import { clock, MAX_IMPORT } from '../ui/storage'
import { mount, byId, saves, two } from './shared'
import './profile.css'

mount(`<div class="profile-screen">
 <section class="profile-heading">
   <div><p class="kicker">Северный порт · Сезон 02</p><h1 class="display">Профиль</h1></div>
   <a class="action" href="/events/">К заездам ${icon('arrow')}</a>
 </section>
 <dl class="totals" id="totals"></dl>
 <div class="profile-columns">
   <section>
     <h2>Лучшие попытки</h2>
     <div id="history"></div>
     <details class="migration">
       <summary>Перенести сохранение из версии 1.0</summary>
       <p>В том же профиле браузера откройте прежний HTML по исходному пути. Скопируйте содержимое <b>tools/export-v1.js</b> из игры в консоль разработчика старой вкладки. Проверьте текст перед запуском. Нажмите Enter и выберите скачанный liven-1.json здесь.</p>
       <p>Импорт обновит настройки «Волны». Старый результат останется в истории без призрака. Исходный файл и сохранение останутся на месте.</p>
       <label class="import-file">Выбрать файл JSON<input type="file" id="import" accept=".json,application/json"></label>
       <output id="importStatus" role="status"></output>
     </details>
   </section>
   <section><h2>Награды</h2><div class="rewards" id="rewards"></div>
   <a class="quiet" href="/garage/">В гараж ${icon('arrow')}</a>
   </section>
 </div>
</div>`)
function render() {
  const { stats, books, goals, legacy } = saves.profile()
  const figures = [
    ['Финиши', stats.finishes],
    ['Победы', stats.wins],
    ['Круги и спринты', stats.laps],
    ['Чистые попытки', stats.clean],
  ] as const
  byId('totals').innerHTML = figures
    .map(([label, value]) => `<div><dt class="tiny">${label}</dt><dd class="digits">${two(value)}</dd></div>`)
    .join('')
  byId('history').innerHTML =
    (books.length
      ? `<table class="profile-table"><thead><tr><th>Заезд</th><th>Лучший круг</th><th>Финиш</th></tr></thead><tbody>${books
          .map(
            (b) => `<tr>
  <th scope="row">${events[b.mode].name}${b.online ? ' · сеть' : ''}<small>${cars[b.car].name} · ${PHYSICS}</small></th>
  <td class="digits">${b.mode === 'sprint' ? '—' : clock(b.best)}</td>
  <td class="digits">${b.mode === 'practice' ? '—' : clock(b.total)}</td></tr>`,
          )
          .join('')}</tbody></table>`
      : `<div class="first-drive">${icon('flag')}<div><b>Впереди первый круг</b><p class="dim">Время появится после финиша или полного круга в тренировке.</p></div></div>`) +
    (legacy.length
      ? `<p class="tiny legacy-head">История · Физика 1.0</p>${legacy.map((t) => `<p class="legacy">Волна · Северный порт <b class="digits">${clock(t)}</b></p>`).join('')}`
      : '')
  byId('rewards').innerHTML = goals
    .map(
      (g, i) => `<article class="reward ${g.open ? 'earned' : ''}">
  <i class="reward-art art${i}"></i>
  <div><h3>${g.name}</h3><p>${g.condition}</p><progress value="${Math.min(g.count, g.target)}" max="${g.target}" aria-label="${g.condition}"></progress></div>
  <strong class="digits">${g.open ? 'Открыто' : g.count + ' / ' + g.target}</strong></article>`,
    )
    .join('')
}
const file = byId<HTMLInputElement>('import')
file.onchange = async () => {
  const doc = file.files?.[0],
    out = byId('importStatus')
  if (!doc) return
  try {
    if (doc.size > MAX_IMPORT || !doc.name.toLowerCase().endsWith('.json'))
      throw new Error('Выберите JSON размером до 2 МБ')
    const result = saves.importLegacy(await doc.text())
    out.textContent =
      'Перенесено · ' +
      [result.options ? 'Настройки' : '', result.lap ? clock(result.lap) : ''].filter(Boolean).join(' и ')
    render()
  } catch (err) {
    out.textContent = err instanceof Error ? err.message : 'Ошибка чтения'
  }
  file.value = ''
}
render()

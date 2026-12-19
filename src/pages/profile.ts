import { cars, PHYSICS } from '../physics/cars'
import { events } from '../simulation/events'
import { icon } from '../ui/icons'
import { clock, MAX_IMPORT } from '../ui/storage'
import { mount, byId, saves, two } from './shared'
import './profile.css'
import './identity.css'

mount(`<div class="profile-screen">
 <section class="profile-heading">
   <div><p class="kicker">Driver record</p><h1 class="display">Profile</h1></div>
   <a class="action" href="/events/">Events ${icon('arrow')}</a>
 </section>
 <dl class="totals" id="totals"></dl>
 <div class="profile-columns">
   <section>
     <h2>Personal bests</h2>
     <div id="history"></div>
     <details class="migration">
       <summary>Import a version 1.0 save</summary>
       <p>Open the original HTML in the same browser profile and location. Review the contents of <b>tools/export-v1.js</b> before pasting them in the old tab’s developer console. Press Enter and select the downloaded JSON file here.</p>
       <p>This updates the Kestrel S setup and adds your old record to your history without a ghost. The original file and save are not changed.</p>
       <label class="import-file">Choose JSON file<input type="file" id="import" accept=".json,application/json"></label>
       <output id="importStatus" role="status"></output>
     </details>
   </section>
   <section><h2>Rewards</h2><div class="rewards" id="rewards"></div>
   <a class="quiet" href="/garage/">Garage ${icon('arrow')}</a>
   </section>
 </div>
</div>`)
function render() {
  const { stats, books, goals, legacy } = saves.profile()
  const figures = [
    ['Finishes', stats.finishes],
    ['Wins', stats.wins],
    ['Laps & sprints', stats.laps],
    ['Clean runs', stats.clean],
  ] as const
  byId('totals').innerHTML = figures
    .map(([label, value]) => `<div><dt class="tiny">${label}</dt><dd class="digits">${two(value)}</dd></div>`)
    .join('')
  byId('history').innerHTML =
    (books.length
      ? `<table class="profile-table"><thead><tr><th>Race</th><th>Best lap</th><th>Finish</th></tr></thead><tbody>${books
          .map(
            (b) => `<tr>
  <th scope="row">${events[b.mode].name}${b.online ? ' · online' : ''}<small>${cars[b.car].name} · ${PHYSICS}</small></th>
  <td class="digits">${b.mode === 'sprint' ? '—' : clock(b.best)}</td>
  <td class="digits">${b.mode === 'practice' ? '—' : clock(b.total)}</td></tr>`,
          )
          .join('')}</tbody></table>`
      : `<div class="first-drive">${icon('flag')}<div><b>Set your first time</b><p class="dim">Complete a race or a full practice lap to see your time here.</p></div></div>`) +
    (legacy.length
      ? `<p class="tiny legacy-head">Archive · Physics 1.0</p>${legacy.map((t) => `<p class="legacy">Kestrel S · North Quay <b class="digits">${clock(t)}</b></p>`).join('')}`
      : '')
  byId('rewards').innerHTML = goals
    .map(
      (g, i) => `<article class="reward ${g.open ? 'earned' : ''}">
  <i class="reward-art art${i}"></i>
  <div><h3>${g.name}</h3><p>${g.condition}</p><progress value="${Math.min(g.count, g.target)}" max="${g.target}" aria-label="${g.condition}"></progress></div>
  <strong class="digits">${g.open ? 'Unlocked' : g.count + ' / ' + g.target}</strong></article>`,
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
      throw new Error('Choose a JSON file up to 2 MB')
    const result = saves.importLegacy(await doc.text())
    out.textContent =
      'Imported · ' +
      [result.options ? 'Settings' : '', result.lap ? clock(result.lap) : ''].filter(Boolean).join(' and ')
    render()
  } catch (err) {
    out.textContent = err instanceof Error ? err.message : 'Read error'
  }
  file.value = ''
}
render()

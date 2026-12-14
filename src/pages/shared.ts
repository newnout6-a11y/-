import { icon } from '../ui/icons'
import { link, localLinks } from '../ui/navigation'
import { Saves, storage } from '../ui/storage'
import logo from '../ui/wordmark.svg?inline'
import './styles.css'

export const diagnostic = new URLSearchParams(location.search).has('check')
export const saves = new Saves(storage(), diagnostic)
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const mark =
  '<svg viewBox="0 0 65 34" fill="currentColor" aria-hidden="true"><path d="M0 33 20 1h12L12 33zm17 0L37 1h12L29 33zm17 0L54 1h11L45 33z" /></svg>'
const sections = [
  ['garage', 'Гараж'],
  ['events', 'Заезды'],
  ['profile', 'Профиль'],
  ['online', 'По сети'],
]
export function mount(content: string) {
  const page = document.body.dataset.page
  byId('app').innerHTML = `
 <header class="port-top">
   <a class="port-logo" aria-label="Ливень · Главная" href="/">${mark}<img src="${logo}" alt="Ливень"/></a>
   <nav aria-label="Разделы">${sections.map(([path, title]) => `<a ${page === path ? 'aria-current="page"' : ''} href="/${path}/">${title}</a>`).join('')}</nav>
   <a class="port-back" href="/">${icon('home')}<span>Главная</span></a>
 </header>
 ${content}
 <output class="save-error" id="saveError" hidden>Браузер не разрешил сохранить изменения</output>`
  localLinks()
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  window.addEventListener('keydown', (e) => {
    if (
      e.key === 'Escape' &&
      !document.querySelector('dialog[open]') &&
      !document.body.hasAttribute('data-in-room')
    )
      location.assign(link('/'))
  })
}
export function saved() {
  byId('saveError').hidden = !saves.failed
}
export const fmt = (n: number, digits = 2) => n.toFixed(digits).replace('.', ',')
export const two = (n: number) => String(n).padStart(2, '0')
export function activate(container: HTMLElement, attribute: string, selected: string) {
  for (const el of container.querySelectorAll<HTMLElement>('[' + attribute + ']'))
    el.setAttribute('aria-pressed', String(el.getAttribute(attribute) === selected))
}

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
  '<svg viewBox="0 0 40 36" fill="currentColor" aria-hidden="true"><path d="M9 2H21L11 34H0ZM24 2H40L23 17L32 34H18L11.5 18Z" /></svg>'
const sections = [
  ['garage', 'Garage'],
  ['events', 'Events'],
  ['profile', 'Profile'],
  ['online', 'Multiplayer'],
]
export function mount(content: string) {
  const page = document.body.dataset.page
  byId('app').innerHTML = `
 <header class="port-top">
   <a class="port-logo" aria-label="KERBLINE · Home" href="/">${mark}<img src="${logo}" alt="KERBLINE"/></a>
   <nav aria-label="Sections">${sections.map(([path, title]) => `<a ${page === path ? 'aria-current="page"' : ''} href="/${path}/">${title}</a>`).join('')}</nav>
   <a class="port-back" href="/">${icon('home')}<span>Home</span></a>
 </header>
 ${content}
 <output class="save-error" id="saveError" hidden>Your browser could not save the changes</output>`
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
export const fmt = (n: number, digits = 2) => n.toFixed(digits)
export const two = (n: number) => String(n).padStart(2, '0')
export function activate(container: HTMLElement, attribute: string, selected: string) {
  for (const el of container.querySelectorAll<HTMLElement>('[' + attribute + ']'))
    el.setAttribute('aria-pressed', String(el.getAttribute(attribute) === selected))
}

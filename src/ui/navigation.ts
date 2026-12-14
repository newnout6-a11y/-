import { isMode, type Mode } from '../simulation/events'

export function link(path: string) {
  const url = new URL(path, location.href)
  const query = new URLSearchParams(location.search)
  for (const k of ['check', 'pace', 'rate']) if (query.has(k)) url.searchParams.set(k, query.get(k)!)
  return url.pathname + url.search + url.hash
}
export function localLinks() {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]'))
    a.href = link(a.getAttribute('href')!)
}
export function raceURL(mode: Mode, launch = false) {
  return link('/race/?mode=' + mode + (launch ? '&start=1' : ''))
}
export function requestMode() {
  const mode = new URLSearchParams(location.search).get('mode')
  return isMode(mode) ? mode : undefined
}
export function inRace() {
  return location.pathname.replace(/index\.html$/, '').replace(/\/$/, '') === '/race'
}
export function changePage(mode: Mode, home: boolean) {
  const path = home ? link('/') : raceURL(mode)
  const replace = home ? !inRace() : inRace()
  const state = home ? {} : { play: mode }
  if (replace) history.replaceState(state, '', path)
  else history.pushState(state, '', path)
  document.title = home ? 'KERBLINE · North Quay' : 'Race · KERBLINE'
}

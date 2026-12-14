const icons: Record<string, string> = {
  garage: '<path d="M2 20V7l10-5 10 5v13M6 20V10h12v10M6 14h12M6 18h12"/>',
  online:
    '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a4.5 4.5 0 0 1 6 0"/><circle cx="12" cy="20" r="1"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14"/>',
  muted: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m-6 0 6-6"/>',
  settings:
    '<path d="m9.6 4 .6-2h3.6l.6 2 2 .9 1.9-.9 2.6 2.6-.9 1.9.9 2L23 11v3l-2.1.6-.9 1.9.9 1.9-2.6 2.6-1.9-.9-2 .9-.6 2h-3.6l-.6-2-2-.9-1.9.9-2.6-2.6.9-1.9-.9-1.9L1 14v-3l2.1-.5.9-2-.9-1.9L5.7 4l1.9.9z" transform="translate(1.2 .6) scale(.9)"/><circle cx="12" cy="12" r="3.45"/>',
  fullscreen: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
  shrink: '<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m16 0h-5v5"/>',
  keyboard:
    '<rect x="1" y="5" width="22" height="14" rx="2.5"/><path d="M5 9h.1M8.45 9h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M5 12h.1m3.35 0h.1m3.4 0h.1m3.4 0h.1m3.4 0h.1M8 15.5h8"/>',
  rain: '<path d="M5 15a4.2 4.2 0 0 1 .2-8.3A6.5 6.5 0 0 1 17.5 8a3.8 3.8 0 1 1 .9 7.5M9 14l-2 5m6-5-3 8m7-8-2 5"/>',
  flag: '<path d="M3 22V4l2-.7C10 1.8 14 6.5 21 3v12c-6 3.6-11-1.7-16 .2l-2 .8" stroke-width="1.65"/><path d="M4 4h5v3.8H4zM9 8l6 .8v4L9 12zm6-3.6 5-.5v4l-5 .8zM4 12l5-.5v3L4 15zm11 1 6-1v3l-6 1z" fill="currentColor" stroke="none"/>',
  timer: '<circle cx="12" cy="14" r="8.25"/><path d="M9 2h6m-3 0v3.5m6.6 3.1L21 6m-9 8 3-4"/>',
  route: '<path d="M4 19h4c7 0 2-6 7-6h2c6 0 6-8 1-8h-3M6 5h3M3 8V2m7 6V2"/><circle cx="3.7" cy="19" r="2"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  slide: '<path d="m5 5 7 7-7 7M13 5l7 7-7 7" stroke-width="2.55"/>',
  enter: '<path d="M20 5v8H4m5-5-5 5 5 5"/>',
  pause: '<path d="M8 5v14m8 0V5" stroke-width="3.5"/>',
  play: '<path d="M6 4v16l14-8z" fill="currentColor" stroke="none"/>',
  restart: '<path d="M3 10a9 9 0 1 1 1.1 7M3 4v6h6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  camera: '<path d="M2 7h5l2-3h6l2 3h5v13H2z"/><circle cx="12" cy="13" r="4"/>',
  left: '<path d="m15 5-7 7 7 7" stroke-width="3"/>',
  right: '<path d="m9 5 7 7-7 7" stroke-width="3"/>',
  cup: '<path d="M6 3h12v4c0 11-12 11-12 0zM6 5H2c0 5 2 7 6 7m10-7h4c0 5-2 7-6 7m-4 3v5m-5 1h10"/>',
  home: '<path d="m2 11 10-8 10 8M5 9v12h14V9"/>',
}
export const icon = (id: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[id]}</svg>`
export function mountIcons() {
  document
    .querySelectorAll<HTMLElement>('[data-icon]')
    .forEach((el) => (el.innerHTML = icon(el.dataset.icon!)))
}

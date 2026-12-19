const strokes={
 play:'<path d="M6 4v16l13-8Z" fill="currentColor"/>',
 expand:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
 shrink:'<path d="M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6"/>',
 settings:'<circle cx="12" cy="12" r="3.4"/><path d="m10 2-.6 2.5-2 .9L5 4.3 2.7 8l1.8 2v3.7l-1.8 2 2.3 4 2.7-1.1 1.8 1 .5 2.4h4l.6-2.5 2-.9 2.4 1.1 2.3-4-1.8-2V10l1.8-2L19 4.3l-2.6 1.1-1.8-.9L14 2Z"/>',
 sound:'<path d="M3 9h4l5-5v16l-5-5H3zM16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14"/>',
 mute:'<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6M22 9l-6 6"/>',
 close:'<path d="M5 5l14 14M5 19 19 5"/>',
 back:'<path d="M21 12H3m8-8-8 8 8 8"/>',
 pause:'<path d="M7 5v14M17 5v14" stroke-width="5" stroke-linecap="square"/>',
 next:'<path d="m8 4 8 8-8 8" stroke-width="2.7"/>',
 prev:'<path d="m16 4-8 8 8 8" stroke-width="2.7"/>',
 arrow:'<path d="m3 4 8 8-8 8m10-16 8 8-8 8" stroke-width="3.5" stroke-linejoin="miter" stroke-linecap="butt"/>',
 garage:'<path d="M2 20V7l10-4 10 4v13M6 16h12l1 4H5zM7 16l1-4h8l1 4M6 9h12M8 19h.1M16 19h.1"/>',
 map:'<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2ZM8 3v15m8-12v15"/>',
 flag:'<path d="M4 22V3m0 1c6-4 9 3 16 0v10c-7 3-10-4-16 0M9 3v9m6-7v10M5 9c6-4 9 3 14 0"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
 check:'<path d="m4 12 5 5L20 6" stroke-width="3"/>',
 camera:'<path d="M3 7h5l2-3h4l2 3h5v13H3z"/><circle cx="12" cy="13" r="4"/>',
 retry:'<path d="M3 4v6h6M4 10a8.5 8.5 0 1 1 0 6"/>',
 nitro:'<path d="M13 2 4 14h7l-1 8 10-13h-7Z" fill="currentColor"/>',
 slide:'<path d="M3 20h5l6-10m0 0 4-7 3 2-4 7zm-4 4h-5M4 7h5m-1-3v6"/>',
 brake:'<circle cx="12" cy="12" r="7"/><path d="M12 8v5m0 3v.2M4 5a11 11 0 0 0 0 14M20 5a11 11 0 0 1 0 14"/>',
 gas:'<path d="M7 21 10 3h9l-3 18zm5-5 1.4-8"/>',
 ad:'<rect x="2" y="5" width="20" height="15" rx="3"/><path d="M10 9v7l5-3.5Z" fill="currentColor"/>',
 cup:'<path d="M7 3h10v6c0 5-3 7-5 7s-5-2-5-7ZM7 5H3c0 4 0 7 5 7m9-7h4c0 4 0 7-5 7m-4 4v5m-4 0h8"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
 path:'<path d="m3 18 5-5-3-5 6-5m1 18 6-6-3-5 6-6"/>',
 wheel:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M3 11h7m4 0h7m-9 3v7"/>',
}
export type Icon=keyof typeof strokes
export function icon(name:Icon){
  return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+strokes[name]+'</svg>'
}
export const credit='<svg class="money" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#f5c56c"/><circle cx="12" cy="12" r="8.4" fill="none" stroke="#7c5125" stroke-width=".85"/><path fill="#49371d" d="M10 7h7l-.6 2.5h-4.9l-1.2 5h4.8l-.7 2.5H8L7 15l1.7-6.4Z"/></svg>'
// Road over a ridge, followed by a five-letter hand-drawn racing wordmark.
export const mark=`<svg class="mark" viewBox="0 0 313 57" role="img" aria-label="TOUGE">
  <circle cx="28.5" cy="28.5" r="28" fill="#d63223"/>
  <path fill="#fff8e8" d="M.8 31 17 24l8-11 4 3 5-2 7 10 15 7-1 2-19-5-5-7-2 3-4-4-6 8-17 6ZM8 48q3-7 22-13 7-2-3-6 18 2 13 7-2 2-11 6t-6 14q-8-1-15-8Z"/>
  <g fill="currentColor" fill-rule="evenodd" transform="translate(79 8) skewX(-13)">
    <path d="M0 0H44V10H29V40H14V10H0Z"/>
    <path d="M57 0H81Q91 0 91 10V29Q91 40 80 40H56Q45 40 45 30V11Q45 0 57 0ZM62 10Q59 10 59 14V27Q59 30 62 30H74Q77 30 77 27V13Q77 10 74 10Z"/>
    <path d="M95 0H109V26Q109 30 112 30H123Q126 30 126 26V0H140V29Q140 40 129 40H106Q95 40 95 29Z"/>
    <path d="M188 0V10H161Q158 10 158 14V27Q158 30 161 30H175V25H166V17H188V40H155Q144 40 144 30V11Q144 0 155 0Z"/>
    <path d="M192 0H231V10H206V15H228V24H206V30H231V40H192Z"/>
  </g>
</svg>`

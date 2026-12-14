import { randomStream } from '../math'
import { courses, type Mode } from '../simulation/events'
import { LENGTH, road, EXIT, HAIRPIN, BRIDGE } from '../simulation/track'

// A nautical chart drawn in the survey coordinates used by the tyres and timing gates.
// Labels and dock silhouettes are placed in the same coordinate system.
const project = (s: number, d = 0) => {
  const p = road(s, d)
  return [Math.round(100 + p.x), Math.round(685 - p.y)]
}
function points(from: number, len: number, side = 0) {
  const count = Math.ceil(len / 4)
  return Array.from({ length: count + 1 }, (_, i) => project(from + (i * len) / count, side).join(',')).join(
    ' ',
  )
}
function print(s: number, name: string, dx: number, dy: number, anchor = 'start') {
  const [x, y] = project(s)
  return `<g transform="translate(${x} ${y})"><path d="M0 0 L${dx} ${dy}" stroke="#a8c1cc" stroke-width="1.6" opacity=".6"/>
 <text text-anchor="${anchor}" x="${dx + (anchor === 'end' ? -7 : 7)}" y="${dy + 6}">${name}</text></g>`
}
function warehouses() {
  const rand = randomStream(1973)
  let shapes = ''
  for (const [x, y, w, h] of [
    [170, 510, 78, 167],
    [427, 161, 154, 66],
    [445, 255, 135, 39],
    [468, 480, 42, 181],
    [162, 730, 117, 77],
    [429, 746, 95, 55],
    [217, 387, 255, 36],
    [175, 475, 103, 21],
    [290, 447, 38, 134],
    [758, 241, 74, 145],
    [705, 166, 129, 40],
    [754, 459, 120, 80],
    [326, 5, 40, 68],
    [166, 819, 68, 8],
    [505, 730, 95, 8],
  ]) {
    shapes += `<g transform="translate(${x} ${y})"><rect width="${w}" height="${h}" fill="#203849" stroke="#405364" stroke-width="1.3"/>`
    if (w > 42 && h > 20)
      for (let i = 7; i < h - 6; i += 10)
        shapes += `<path d="M5 ${i}h${w - 12}" stroke="#465f70" stroke-width="2" opacity="${0.21 + rand() * 0.6}"/>`
    shapes += '</g>'
  }
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 4; i++)
      shapes += `<rect x="${396 + j * 9}" y="${468 + i * 57}" width="6" height="49" fill="${rand() > 0.45 ? '#375568' : '#2b4658'}"/>`
  for (let j = 0; j < 9; j++)
    shapes += `<path d="M${93 + j * 17} 660 l0 64 M${111 + j * 17} 660 l0 64" stroke="#47637a" stroke-width="1.4" opacity=".64"/>`
  return shapes
}
const point = (x: number, y: number, txt: string, color: string) =>
  `<circle cx="${x}" cy="${y}" r="13" fill="#0b1724" stroke="${color}" stroke-width="5"/><text x="${x + 25}" y="${y + 8}" fill="${color}" class="point">${txt}</text>`
export function chart(mode: Mode) {
  const sprint = mode === 'sprint',
    c = sprint ? courses.docks : courses.port
  const ring = points(0, LENGTH)
  const [fx, fy] = project(c.start + c.length)
  const [sx, sy] = project(c.start)
  const active = sprint ? points(c.start, c.length) : ring
  let gates = ''
  for (const [idx, n] of c.splits.slice(0, 2).entries()) {
    const [x, y] = project(c.start + (c.length * n) / c.gates)
    gates += `<g transform="translate(${x},${y})"><circle r="9" fill="#ff7233" stroke="#091927" stroke-width="4"/><text x="-12" y="-17" class="split-label" text-anchor="end">С${idx + 1}</text></g>`
  }
  return `<svg class="chart" role="img" aria-label="Схема маршрута ${c.name}" viewBox="-65 -10 910 972" xmlns="http://www.w3.org/2000/svg">
 <defs>
 <pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M0 60V0H60" fill="none" stroke="#78bfdf" stroke-width="1" opacity=".25"/></pattern>
 <pattern id="hatch" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M1 2h6" stroke="#6294a9" stroke-width="1.5" opacity=".45"/></pattern>
 <filter id="trace" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="13"/></filter>
 </defs>
 <g class="chart-base">
 <path d="M50 377 L118 377 118 470 182 470 182 387 295 387 295 235 375 235 375 76 470 76 470 -60 925 -60 925 630 790 630 790 698 610 698 610 853 465 853 465 935 34 935 34 795 62 795 62 648 50 648Z" fill="#213847"/>
 <path d="M-135 75h405v86h-72v83h-115v53h-218zM106 985h-260V718h142v222h118z" fill="#1f3846" stroke="#3f6574" stroke-width="2"/>
 <path d="M121 376V241H52V142h251V-40H-98v970H18V707H-28V390Z M386 631h86v-64h-62V492h-25z" fill="url(#hatch)" opacity=".7"/>
 <path d="M0 829V445H39V319H221V199H278V156H349V61H451V-60 M504 931V880H643V736H833" stroke="#6c9fb2" opacity=".4" fill="none" stroke-dasharray="13 9" stroke-width="1.6"/>
 ${warehouses()}
 <path d="M179 687h120V443h241V308H410V122M496 817h199V451h210 M765 -42V91H445v173" stroke="#3a576a" stroke-width="8" fill="none"/>
 <path d="M251 97v86h-62v49h-33v53h-201 M462 798H130 M733 57V756" fill="none" stroke="#7290a2" stroke-width="1.5" opacity=".65"/>
 <path d="M416 420L465 420 465 489 428 489 428 653 395 653 395 421Z" fill="#112a39" stroke="#587a8c" stroke-width="1.4"/>
 <path d="M402 472l10 -14 10 14v118h-20z" fill="#537182"/>
 <rect x="-160" y="-120" width="1200" height="1250" fill="url(#grid)"/>
 </g>
 <g fill="none" stroke-linejoin="round" stroke-linecap="round">
 <polyline points="${ring}" stroke="#06121d" stroke-width="36"/>
 <polyline points="${ring}" stroke="#456377" stroke-width="29"/>
 <polyline points="${ring}" stroke="#0b1e2e" stroke-width="25"/>
 <polyline points="${active}" stroke="#b9fcff" stroke-width="14" filter="url(#trace)" opacity=".53"/>
 <polyline points="${active}" stroke="#ebf6ff" stroke-width="8"/>
 <polyline points="${points(c.start + (c.length * c.splits[0]) / c.gates, (c.length * (c.splits[1] - c.splits[0])) / c.gates)}" stroke="#ff7738" stroke-width="9"/>
 <polyline points="${points(EXIT - 187, 175, -17)}" stroke="#89b7ca" stroke-width="2.6" stroke-dasharray="8 6"/>
 <polyline points="${points(EXIT - 187, 175, 17)}" stroke="#89b7ca" stroke-width="2.6" stroke-dasharray="8 6"/>
 <polyline points="${points(BRIDGE.start, 490, 17)}" stroke="#83a3b6" stroke-width="2.4"/>
 <polyline points="${points(BRIDGE.start, 490, -17)}" stroke="#83a3b6" stroke-width="2.4"/>
 </g>
 <g class="chart-notes">
 ${print(BRIDGE.start + 123, 'МОСТ', -90, -48, 'end')}
 ${print(EXIT - 118, 'ТОННЕЛЬ 07', 34, -22)}
 ${print(HAIRPIN + 53, 'ШПИЛЬКА', 40, 45)}
 ${print(2108, 'ДОК 07', 40, -40)}
 ${print(163, 'НАБЕРЕЖНАЯ', 49, -34)}
 </g>
 ${gates}
 ${sprint ? point(sx, sy, 'СТАРТ', '#ff7738') : ''}
 ${point(fx, fy, sprint ? 'ФИНИШ' : 'СТАРТ / ФИНИШ', '#f4fbff')}
 <g transform="translate(8 84)" class="compass"><path fill="#99c8d7" d="M0 -18l11 31L0 7l-11 6z"/><text y="-27" text-anchor="middle">С</text></g>
 <g transform="translate(633 890)" class="compass"><path stroke="#82aec3" stroke-width="3" d="M0 0h100M0-7v12m100-12v12"/><text x="50" y="27" text-anchor="middle">100 м</text></g>
 </svg>`
}

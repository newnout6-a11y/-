import { preloadStudio } from '../render/studio'
import { preloadCarModels } from '../render/coupe'
import { Showroom } from '../render/showroom'
import { cars, stock, type CarId } from '../physics/cars'
import { palette, type Rim, type Finish } from '../simulation/entry'
import { events } from '../simulation/events'
import { icon } from '../ui/icons'
import { raceURL } from '../ui/navigation'
import { activate, byId, diagnostic, fmt, mount, reduced, saved, saves } from './shared'
import './garage.css'
import './identity.css'

const settings = saves.read(reduced)
let look = saves.look(settings.car)
const { goals } = saves.profile()
const option = (value: string, title: string, goal?: number) =>
  `<option value="${value}" ${goal !== undefined && !goals[goal].open ? 'disabled' : ''}>${title}${goal !== undefined && !goals[goal].open ? ' · locked' : ''}</option>`
mount(`<div class="service" id="service">
 <canvas id="garage-canvas" tabindex="0" aria-label="Vehicle viewer. Drag or use the arrows to orbit. Use the wheel or plus and minus to zoom."></canvas>
 <div id="bayLoading">Opening studio…</div>
 <div class="service-heading"><p class="kicker">Garage · Studio 01</p>
  <div class="model-title"><h1 class="display" id="carName"></h1><span id="carBody"></span></div>
  <div id="specs" class="car-data"></div>
 </div>
 <aside class="tuning" id="tuning">
   <div class="model-list">
    ${Object.entries(cars)
      .map(([id, c]) => `<button data-car="${id}">${c.name}</button>`)
      .join('')}
   </div>
   <div class="tabs"><button data-tab="paintPanel">Exterior</button><button data-tab="tunePanel">Handling</button></div>
   <div id="paintPanel" class="tune-block">
    <div class="color-title"><span>Paint</span><strong id="colorName"></strong></div>
    <div id="colors">${palette
      .map(([color, label], i) => {
        const locked = i === 6 && !goals[0].open
        return `<button class="chip" style="--paint:#${color.toString(16).padStart(6, '0')}" data-color="${color}" aria-label="${label}" title="${label}${locked ? ' · ' + goals[0].condition : ''}" ${locked ? 'disabled' : ''}>${locked ? '×' : ''}</button>`
      })
      .join('')}</div>
    <label>Finish<select class="custom-select" id="coat">${option('lacquer', 'Gloss')}${option('satin', 'Satin')}${option('matte', 'Matte', 2)}</select></label>
    <label>Wheels<select class="custom-select" id="rim">${option('silver', 'Silver')}${option('graphite', 'Graphite')}${option('bronze', 'Bronze', 1)}</select></label>
    <a class="unlock" href="/profile/">View rewards ${icon('arrow')}</a>
   </div>
   <div id="tunePanel" class="tune-block" hidden>
    <p class="tiny" id="tuneMode"></p>
    <label>Steering<select id="wheelProfile" class="custom-select">${option('standard', 'Standard')}${option('sport', 'Sport')}</select></label>
    <label class="slider"><span>Front brake bias <output id="biasValue"></output></span><input id="bias" type="range" min="50" max="72" step="1"></label>
    <label class="slider"><span>Grip balance <output id="balanceValue"></output></span><input id="balance" type="range" min="-100" max="100" step="5"></label>
    <div class="balance-key"><span>Rear</span><span>Front</span></div>
    <button id="resetSetup" class="unlock">Reset setup</button>
   </div>
   <a class="action" id="testDrive">Test drive ${icon('arrow')}</a>
   <a class="quiet" href="/events/">Select event</a>
 </aside>
 <div class="view-tools">
  <div class="views">
    <button data-view="front">Front</button>
    <button data-view="side">Side</button>
    <button data-view="rear">Rear</button>
    <button data-view="inside" id="enterCabin">Cockpit</button>
    <button id="openPhoto" title="Photo mode" aria-label="Photo mode">${icon('camera')}Photo</button>
  </div>
  <span>Drag to orbit · Scroll to zoom</span>
 </div>
 <div class="studio-tools" id="photoTools" hidden>
   <button id="closePhoto">${icon('back')} Garage</button>
   <button id="takePhoto" class="action">Save PNG</button>
 </div>
 <button id="leaveCabin" class="action" hidden>${icon('back')} Back to exterior</button>
</div>`)
const canvas = byId<HTMLCanvasElement>('garage-canvas')
if (diagnostic) canvas.dataset.diagnostic = 'yes'
const rim = byId<HTMLSelectElement>('rim'),
  coat = byId<HTMLSelectElement>('coat'),
  profile = byId<HTMLSelectElement>('wheelProfile')
const bias = byId<HTMLInputElement>('bias'),
  balance = byId<HTMLInputElement>('balance')
const drive = byId<HTMLAnchorElement>('testDrive')
function drawControls() {
  const c = cars[settings.car]
  byId('carName').textContent = c.name
  byId('carBody').textContent = c.body
  const data = [
    ['Mass', c.mass, 'kg'],
    ['Torque', c.peakTorque, 'N·m'],
    ['Wheelbase', fmt(c.wheelbase), 'm'],
    ['Front torque', Math.round(c.frontDrive * 100), '%'],
  ]
  byId('specs').innerHTML = data
    .map(
      ([k, v, u]) =>
        `<div><span class="tiny">${k}</span><b class="digits">${v} <small>${u}</small></b></div>`,
    )
    .join('')
  activate(byId('tuning'), 'data-car', settings.car)
  activate(byId('colors'), 'data-color', String(look.color))
  byId('colorName').textContent = palette.find((p) => p[0] === look.color)?.[1] ?? 'Custom'
  byId('tuneMode').textContent = events[settings.mode].name
  rim.value = look.rim
  coat.value = look.finish
  profile.value = settings.profile
  bias.value = String(Math.round(settings.bias * 100))
  balance.value = String(Math.round(settings.balance * 100))
  byId('biasValue').textContent = bias.value + '%'
  byId('balanceValue').textContent = (settings.balance > 0 ? '+' : '') + balance.value + '%'
  drive.href = raceURL('practice', true) + '&test=' + settings.mode
}
function tab(id: string) {
  byId('paintPanel').hidden = id !== 'paintPanel'
  byId('tunePanel').hidden = id !== 'tunePanel'
  activate(byId('tuning'), 'data-tab', id)
}
tab('paintPanel')
drawControls()

function init() {
  const room = new Showroom(canvas, settings, look)
  byId('bayLoading').hidden = true
  const apply = () => {
    room.appearance(look)
    saves.save(settings)
    saves.paint(settings.car, look)
    drawControls()
    saved()
  }
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-car]'))
    el.onclick = () => {
      const car = el.dataset.car as CarId
      Object.assign(settings, saves.read(reduced, settings.mode, car))
      look = saves.look(car)
      room.choose(car, look)
      apply()
    }
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-tab]'))
    el.onclick = () => tab(el.dataset.tab!)
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-color]'))
    el.onclick = () => {
      look.color = Number(el.dataset.color)
      apply()
    }
  rim.onchange = () => {
    look.rim = rim.value as Rim
    apply()
  }
  coat.onchange = () => {
    look.finish = coat.value as Finish
    apply()
  }
  profile.onchange = () => {
    settings.profile = profile.value === 'sport' ? 'sport' : 'standard'
    apply()
  }
  bias.oninput = () => {
    settings.bias = Number(bias.value) / 100
    apply()
  }
  balance.oninput = () => {
    settings.balance = Number(balance.value) / 100
    apply()
  }
  byId('resetSetup').onclick = () => {
    Object.assign(settings, stock(settings.car))
    apply()
  }
  function view(kind: Parameters<Showroom['view']>[0]) {
    room.view(kind)
    const inside = room.inside
    byId('service').classList.toggle('inside', inside)
    byId('leaveCabin').hidden = !inside
    activate(byId('service'), 'data-view', kind)
  }
  for (const el of document.querySelectorAll<HTMLButtonElement>('[data-view]'))
    el.onclick = () => view(el.dataset.view as Parameters<Showroom['view']>[0])
  byId('leaveCabin').onclick = () => view('orbit')
  const tools = byId('photoTools')
  const saveImage = byId<HTMLButtonElement>('takePhoto')
  function photoMode(active: boolean) {
    document.body.classList.toggle('studio-full', active)
    tools.hidden = !active
    room.photoMode(active)
    if (active) canvas.focus({ preventScroll: true })
    else byId('openPhoto').focus({ preventScroll: true })
  }
  byId('openPhoto').onclick = () => photoMode(true)
  byId('closePhoto').onclick = () => photoMode(false)
  saveImage.onclick = async () => {
    saveImage.disabled = true
    try {
      const png = await room.snapshot()
      if (!png) {
        saveImage.textContent = 'Try again'
        return
      }
      const link = document.createElement('a')
      link.download = 'KERBLINE-' + cars[settings.car].name.replaceAll(' ', '-') + '.png'
      link.href = URL.createObjectURL(png)
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      saveImage.textContent = 'Save PNG'
    } finally {
      saveImage.disabled = false
    }
  }
  canvas.addEventListener('pointerdown', () => activate(byId('service'), 'data-view', 'orbit'))
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Escape' && !tools.hidden) {
        e.stopImmediatePropagation()
        photoMode(false)
      } else if (e.code === 'Escape' && room.inside) {
        e.stopImmediatePropagation()
        view('orbit')
      }
    },
    { capture: true },
  )
}
try {
  await Promise.all([preloadCarModels(), preloadStudio()])
  init()
} catch (error) {
  byId('bayLoading').textContent = 'The studio requires WebGL 2. Enable hardware acceleration in your browser.'
  console.error(error)
}

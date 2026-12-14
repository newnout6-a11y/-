import { Showroom } from '../render/showroom'
import { cars, stock, type CarId } from '../physics/cars'
import { palette, type Rim, type Finish } from '../simulation/entry'
import { events } from '../simulation/events'
import { icon } from '../ui/icons'
import { raceURL } from '../ui/navigation'
import { activate, byId, diagnostic, fmt, mount, reduced, saved, saves } from './shared'
import './garage.css'

const settings = saves.read(reduced)
let look = saves.look(settings.car)
const { goals } = saves.profile()
const option = (value: string, title: string, goal?: number) =>
  `<option value="${value}" ${goal !== undefined && !goals[goal].open ? 'disabled' : ''}>${title}${goal !== undefined && !goals[goal].open ? ' · закрыто' : ''}</option>`
mount(`<div class="service" id="service">
 <canvas id="garage-canvas" tabindex="0" aria-label="Осмотр автомобиля. Вращение мышью и стрелками, приближение колёсиком или плюс и минус."></canvas>
 <div id="bayLoading">Открываем ангар…</div>
 <div class="service-heading"><p class="kicker">Гараж · Док № 7</p>
  <div class="model-title"><h1 class="display" id="carName"></h1><span id="carBody"></span></div>
  <div id="specs" class="car-data"></div>
 </div>
 <aside class="tuning" id="tuning">
   <div class="model-list">
    ${Object.entries(cars)
      .map(([id, c]) => `<button data-car="${id}">${c.name}</button>`)
      .join('')}
   </div>
   <div class="tabs"><button data-tab="paintPanel">Кузов</button><button data-tab="tunePanel">Управление</button></div>
   <div id="paintPanel" class="tune-block">
    <div class="color-title"><span>Цвет</span><strong id="colorName"></strong></div>
    <div id="colors">${palette
      .map(([color, label], i) => {
        const locked = i === 6 && !goals[0].open
        return `<button class="chip" style="--paint:#${color.toString(16).padStart(6, '0')}" data-color="${color}" aria-label="${label}" title="${label}${locked ? ' · ' + goals[0].condition : ''}" ${locked ? 'disabled' : ''}>${locked ? '×' : ''}</button>`
      })
      .join('')}</div>
    <label>Покрытие<select class="custom-select" id="coat">${option('lacquer', 'Глянец')}${option('satin', 'Сатин')}${option('matte', 'Матовый', 2)}</select></label>
    <label>Диски<select class="custom-select" id="rim">${option('silver', 'Серебро')}${option('graphite', 'Графит')}${option('bronze', 'Бронза', 1)}</select></label>
    <a class="unlock" href="/profile/">Условия открытия ${icon('arrow')}</a>
   </div>
   <div id="tunePanel" class="tune-block" hidden>
    <p class="tiny" id="tuneMode"></p>
    <label>Руль<select id="wheelProfile" class="custom-select">${option('standard', 'Стандарт')}${option('sport', 'Спорт')}</select></label>
    <label class="slider"><span>Передние тормоза <output id="biasValue"></output></span><input id="bias" type="range" min="50" max="72" step="1"></label>
    <label class="slider"><span>Баланс сцепления <output id="balanceValue"></output></span><input id="balance" type="range" min="-100" max="100" step="5"></label>
    <div class="balance-key"><span>Задняя ось</span><span>Передняя ось</span></div>
    <button id="resetSetup" class="unlock">Сбросить настройку</button>
   </div>
   <a class="action" id="testDrive">Тестовый выезд ${icon('arrow')}</a>
   <a class="quiet" href="/events/">Выбрать заезд</a>
 </aside>
 <div class="view-tools">
  <div class="views">
    <button data-view="front">Спереди</button>
    <button data-view="side">Сбоку</button>
    <button data-view="rear">Сзади</button>
    <button data-view="inside" id="enterCabin">${icon('camera')}Салон</button>
  </div>
  <span>Вращайте и приближайте</span>
 </div>
 <button id="leaveCabin" class="action" hidden>${icon('back')} К машине</button>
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
    ['Масса', c.mass, 'кг'],
    ['Момент', c.peakTorque, 'Н·м'],
    ['База', fmt(c.wheelbase), 'м'],
    ['Тяга вперёд', Math.round(c.frontDrive * 100), '%'],
  ]
  byId('specs').innerHTML = data
    .map(
      ([k, v, u]) =>
        `<div><span class="tiny">${k}</span><b class="digits">${v} <small>${u}</small></b></div>`,
    )
    .join('')
  activate(byId('tuning'), 'data-car', settings.car)
  activate(byId('colors'), 'data-color', String(look.color))
  byId('colorName').textContent = palette.find((p) => p[0] === look.color)?.[1] ?? 'Свой'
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
  canvas.addEventListener('pointerdown', () => activate(byId('service'), 'data-view', 'orbit'))
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Escape' && room.inside) {
        e.stopImmediatePropagation()
        view('orbit')
      }
    },
    { capture: true },
  )
}
try {
  init()
} catch (error) {
  byId('bayLoading').textContent = 'Для осмотра нужен WebGL 2. Включите аппаратное ускорение браузера.'
  console.error(error)
}

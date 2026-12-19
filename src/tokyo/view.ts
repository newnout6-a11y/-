import { type CarId, cars, finishes, wheels, fleet } from './cars'
import type {Sight} from './tour'
import {guidePage} from './guide'
import {directions,type Guide} from './navigation'
import { courses, type Route, clamp, closePassGoal, driftGoal, trialLength } from './course'
import type { Language } from './platform'
import { type Profile, type Prize } from './profile'
import { icon, type Icon, credit, mark } from './icons'
import type { Drive, Result, Incident } from './drive'
import sources from '../../art/tokyo/sources.json'
import recordings from './media/sound/recordings.json'
import {firstBend} from './coaching'
import type { Channel } from './acoustics'

export type Screen='menu'|'garage'|'routes'|'options'|'controls'|'credits'|'drive'|'pause'|'photo'|'result'|'loading'|'trial'|'error'
const numbers = new Intl.NumberFormat('ru-RU')
export const num=(n:number)=>numbers.format(Math.round(n))
export const chrono=(seconds:number)=>{
  const n=Math.round(seconds*100)
  return Math.floor(n/6000)+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0')
}
export const hex=(n:number)=>'#'+n.toString(16).padStart(6,'0')
const labels={
  night:['Шашки','Сюто C1','Проведи '+closePassGoal+' близких обгонов','Traffic','Shuto C1','Make '+closePassGoal+' close passes'],
  pass:['Дрифт','Перевал Хаконе','Проедь '+driftGoal+' м в заносе','Drift','Hakone pass','Drift for '+driftGoal+' m'],
  bay:['Гонка','Токийский залив','Финишируй первым','Sprint','Tokyo Bay','Finish first'],
}
const tip:Record<Incident,[string,string]>={
  break:['Секция сорвана','Rail torn off'],marker:['Сбит щит','Marker hit'],cone:['Сбит конус','Clipped cone'],close:['Близкий обгон','Close pass'],pass:['Обгон','Pass'],hit:['Контакт','Contact'],rail:['Ограждение','Barrier'],
  drift:['Дрифт','Drift'],gate:['Между конусами','Gate'],draft:['Воздушный мешок','Slipstream'],boost:['Нитро','Nitro'],
  launch:['Старт','Go'],finish:['Финиш','Finish'],lost:['Время вышло','Time up']
}
export type Stats={car:CarId;profile:Profile;lang:Language;screen:Screen;touch:boolean;trial:boolean;clip?:boolean;
  persisted:boolean;canWatch:boolean;adBusy:boolean;message:string;result?:Result;prize?:Prize;confirm?:boolean;guide:Guide}
const bid=(action:string,title:string,cls='',start='',end='')=>
  `<button data-act="${action}" class="${cls}">${start}<span>${title}</span>${end}</button>`
const key=(action:string,title:string,glyph:Icon,cls='')=>
  `<button data-act="${action}" aria-label="${title}" class="square ${cls}">${icon(glyph)}</button>`
const press=(action:string,title:string,glyph:Icon,cls='')=>
  `<button data-hold="${action}" aria-label="${title}" class="tap ${cls}">${icon(glyph)}</button>`
const cash=(n:number)=>`<span class="amount">${credit}${num(n)}</span>`
const km=(s:number,ru:boolean)=>(s/1000).toFixed(2).replace('.',ru?',':'.')+(ru?' км':' km')
function record(p:Profile,id:Route,ru:boolean) {
  const r=p.records[id]
  if(!r.finishes)return '—'
  return id==='night'?num(r.score):id==='pass'?num(r.drift)+(ru?' м':' m'):chrono(r.time/1000)
}
function colorSlot(n:number,action:string,selected:boolean,title:string){
  return `<button class="swatch ${selected?'selected':''}" data-act="${action}" aria-label="${title}" style="--paint:${hex(n)}">${selected?icon('check'):''}</button>`
}
export function markup(state:Stats) {
  const {screen,profile:p,car:id,trial,lang}=state
  const c=cars[id],owned=p.owned.includes(id),ru=lang==='ru'
  const t=(r:string,e:string)=>ru?r:e
  const text=(route:Route,idx:number)=>labels[route][idx+(ru?0:3)]
  const route=p.route, prefs=p.prefs
  const back=key('back',t('Назад','Back'),'back')
  const goal=cars[p.goal]
  const saving=p.owned.length<fleet.length
  const amount=`${credit}<b>${num(p.cash)}</b>`
  const wallet=screen==='menu'&&saving?
    `<button data-act="target" class="wallet saving" title="${t('В гараж','Go to garage')}">
      ${amount}<span>${goal.model} ${p.cash>=goal.price?icon('check'):' / '+num(goal.price)}</span>
      <i style="--portion:${clamp(p.cash/goal.price,0,1)}"></i>
    </button>`:`<div class="wallet">${amount}</div>`
  const top=`<nav class="corner">${wallet}
    ${key('sound',t('Звук','Sound'),prefs.sound?'sound':'mute')}
    ${key('settings',t('Настройки','Settings'),'settings')}</nav>`
  const header=(s:string)=>`<header>${back}<h2>${s}</h2></header>`
  const selector=`<div class="selector">
    ${key('prev',t('Предыдущая машина','Previous car'),'prev')}
    <button data-act="garage" class="model" aria-label="${t('Гараж','Garage')}">
      <small>${owned?'':icon('lock')}${c.make} <i>/</i> ${c.series} <i>/</i> ${c.year}</small>
      <strong>${c.model}</strong>
    </button>
    ${key('next',t('Следующая машина','Next car'),'next')}
  </div>`
  const start=(action='play',title=owned?t('На старт','Race'):t('Тест-драйв','Test drive'))=>
    bid(action,title,'primary', '',icon('arrow'))
  const menu=bid('home',t('В меню','Main menu'),'secondary',icon('back'))
  const ad=state.adBusy?t('Открываем видео…','Opening video…'):t('Удвоить за видео','Double with video')
  const temp=state.message?`<div role="status" class="toast">${state.message}</div>`:''
  const fullTitle=t('TOUGE — За рулём в Японии','TOUGE — Driving in Japan')
  const saveWarning=!state.persisted?t('Хранилище недоступно. Прогресс сохранится до закрытия вкладки.','Storage unavailable. Progress lasts until the tab is closed.'):''
  const persist=saveWarning?`<div class="save-warning">${saveWarning}</div>`:''
  switch(screen){
    case 'loading':
      return `<section class="loading">${mark}<div class="load-track"><i></i></div><small>${t('Подготовка трассы','Preparing road')}</small></section>`
    case 'error':
      return `<section class="loading"><h2>${t('Не удалось загрузить трассу','Track unavailable')}</h2><p>${state.message}</p>${bid('retry-load',t('Повторить','Retry'),'primary',icon('retry'))}</section>`
    case 'menu':
      return `<section class="home ${route}">
        ${top}
        <h1 class="wordmark" aria-label="${fullTitle}">${mark}</h1>
        <div class="menu-bar">
          ${selector}
          <div class="quick">
            ${bid('garage',t('Гараж','Garage'),'link',icon('garage'))}
            ${bid('routes',t('Все заезды','All events'),'link',icon('map'))}
            ${p.tour?bid('drift',t('Дрифт на время','Timed drift'),'link',icon('flag')):
              bid('free',t('Без таймера','Free drive'),'link',icon('path'))}
          </div>
          <div class="launch">
            <button data-act="play" class="primary enter">
              <span><strong>${!owned?t('Тест-драйв','Test drive'):p.tour?t('Свободный дрифт','Free drift'):text(route,0)}</strong>
              <small>${!owned?trialLength+t(' м без наград',' m without rewards'):p.tour?t('Хаконе · 9,3 км без таймера','Hakone · 9.3 km without a timer'):text(route,1)+' · '+km(courses[route].length,ru)}</small></span>
              ${icon('arrow')}
            </button>
          </div>
        </div>
        ${persist}${temp}
      </section>`
    case 'garage': {
      const look=p.livery[id]
      const spec=(k:string,v:string,amount:number)=>`<div class="spec"><span>${k}</span><b>${v}</b><div><i style="width:${Math.min(100,amount)}%"></i></div></div>`
      const body=owned?`<div class="paintset">
        <div class="style-label"><strong>${t('Кузов','Paint')}</strong>
        <button data-act="satin">${look.satin?t('Сатин','Satin'):t('Металлик','Metallic')} ${icon('next')}</button></div>
        <div class="paints">${[c.paint,...finishes.filter(n=>n!==c.paint)].slice(0,10).map((n,i)=>colorSlot(n,'paint-'+n,n===look.paint,t('Цвет ','Color ')+(i+1))).join('')}</div>
        <div class="style-label"><strong>${t('Диски','Rims')}</strong>${id==='r34'?'':`<button data-act="spokes">${look.spokes?t('6 спиц','6 spoke'):t('Заводские','Stock')} ${icon('next')}</button>`}</div>
        <div class="paints alloys">${wheels.map((n,i)=>colorSlot(n,'rim-'+i,i===look.rim,t('Диски ','Rims ')+(i+1))).join('')}</div>
      </div>`:`<div class="buy">
        <small>${t('Цена машины','Car price')}</small><strong>${cash(c.price)}</strong>
        <div class="progress"><i style="width:${Math.min(100,p.cash/c.price*100)}%"></i></div>
        <p>${p.cash<c.price?t('Осталось накопить ','Still needed ')+num(c.price-p.cash):t('Хватает на покупку','Ready to buy')}</p>
        <p>${t('Первые '+trialLength+' м бесплатно. Без наград и списаний.','Try the first '+trialLength+' m for free. No rewards or charges.')}</p>
      </div>`
      return `<section class="garage">
        ${header(t('Гараж','Garage'))}<div class="corner">${wallet}</div>
        <aside class="tune">
          <small>${c.make} / ${c.year}</small>
          <h3>${c.model} <em>${c.series}</em></h3>
          <div class="specs">
            ${spec(t('Скорость','Speed'),c.speed+t(' км/ч',' km/h'),c.speed/3.25)}
            ${spec(t('Разгон','Acceleration'),Math.round(c.power*9.4)+'/100',c.power*9.4)}
            ${spec(t('Зацеп','Grip'),Math.round(c.grip*90)+'/100',c.grip*90)}
            ${spec(t('Дрифт','Drift'),Math.round(c.drift*79)+'/100',c.drift*79)}
          </div>
          ${body}
        </aside>
        <div class="garage-buttons">
          ${owned?start('select',t('Выбрать','Select')):p.cash>=c.price?
            bid('purchase',state.confirm?t('Подтвердить','Confirm'):t('Купить','Buy'),'primary','',cash(c.price))+bid('play',t('Тест-драйв','Test drive'),'secondary',icon('wheel')):
            start()+bid('goal',p.goal===id?t('Уже в целях','Current goal'):t('Копить на эту','Set as goal'),'secondary',icon('flag'))}
        </div>
        <div class="turn">${icon('wheel')} ${t('Потяни, чтобы осмотреть','Drag to look around')}</div>
        ${selector}${persist}${temp}
      </section>`
    }
    case 'routes':{
      const g=state.guide
      const tabs=`<header>${back}<div class="guide-tabs">
        <button data-act="guide-tour" aria-pressed="${!g.events}">${icon('map')}${t('Хаконе','Hakone')}</button>
        ${g.position?'':`<button data-act="guide-events" aria-pressed="${g.events}">${icon('flag')}${t('Заезды','Events')}</button>`}
        </div></header>`
      return `<section class="sheet routes ${g.events?'events':'field-guide'}">${tabs}
        <div class="corner">${wallet}</div>
        ${!g.events?guidePage(g,p,ru,!owned):`<div class="routes-list">
        ${(Object.keys(courses) as Route[]).map(k=>`<button class="map-card ${!p.tour&&route===k?'current':''}" data-act="map-${k}">
          <div class="cover ${k}"><span>${km(courses[k].length,ru)}</span>
          ${!p.tour&&route===k?icon('check'):''}<div><small>${text(k,1)}</small><h3>${text(k,0)}</h3></div></div>
          <div class="brief"><strong>${text(k,2)}</strong><p>${p.stamps.includes(k)?icon('check')+t('Бонус получен','Bonus received'):t('Цель дня ','Daily goal ')+cash(400)}</p>
          <div>${t('Рекорд','Best')} <b>${record(p,k,ru)}</b></div></div></button>`).join('')}
        </div>`}${temp}</section>`
    }
    case 'options':{
      const row=(s:string,a:string,v:string)=>`<button data-act="${a}" class="setting"><span>${s}</span><b>${v} ${icon('next')}</b></button>`
      const on=(v:boolean)=>v?t('Вкл','On'):t('Выкл','Off')
      const slider=(id:Channel,name:string)=>{
        const pct=Math.round(prefs[id]*100)
        return `<label class="channel"><span>${name}</span><output>${pct}%</output>
          <input type="range" aria-label="${name}" min="0" max="100" data-channel="${id}" value="${pct}" style="--level:${pct}%"></label>`
      }
      return `<section class="sheet options">${header(t('Настройки','Settings'))}
        <div class="option-body">
        <div class="switches">
          ${row(t('Камера','Camera'),'camera',[t('Близкая','Chase'),t('Дальняя','Far'),t('Капот','Hood')][prefs.view])}
          ${row(t('Помощь в вождении','Driving assist'),'assist',on(prefs.assist))}
          ${row(t('Приборы и подсказки','Instruments and tips'),'minimal',on(!prefs.minimal))}
          ${row(t('Фары','Headlights'),'lights',on(prefs.lights))}
          ${row(t('Свет на перевале','Pass lighting'),'dawn',prefs.dawn?t('Рассвет','Sunrise'):t('Закат','Sunset'))}
          ${row(t('Графика','Graphics'),'quality',[t('Экономно','Low'),t('Баланс','Balanced'),t('Максимум','High')][prefs.quality])}
          ${row(t('Язык','Language'),'lang',ru?'Русский':'English')}
          <div class="setting-links">${bid('controls',t('Управление','Controls'),'text-btn',icon('wheel'))}
          ${bid('credits',t('Авторы и лицензии','Credits and licenses'),'text-btn','',icon('next'))}</div>
        </div><div class="mixer">
          ${row(t('Звук игры','Game audio'),'sound',on(prefs.sound))}
          ${slider('volume',t('Общая громкость','Master'))}
          ${slider('motor',t('Автомобиль','Car'))}
          ${slider('road',t('Дорога и окружение','Road and ambience'))}
          ${slider('effects',t('Интерфейс','Interface'))}
        </div></div>${temp}</section>`
    }
    case 'controls':{
      const list=(title:string,keys:string[][])=>`<div class="keys"><h3>${title}</h3>${keys.map(([a,b])=>`<div><span>${a}</span><kbd>${b}</kbd></div>`).join('')}</div>`
      return `<section class="sheet options controls">${header(t('Управление','Controls'))}
        <div class="option-body">${list(t('За рулём','Driving'),[
          [t('Газ и тормоз','Gas and brake'),'W S / ↑ ↓'],[t('Руль','Steer'),'A D / ← →'],[t('Ручник','Handbrake'),t('Пробел / J / ПКМ','Space / J / RMB')],
          [t('Камера / вид назад','Camera / look back'),'C / B'],[t('Поворотники','Indicators'),'Q E'],
          [t('Фары / гудок','Lights / horn'),'L / H'],[t('Нитро в соревнованиях','Event boost'),'Shift'],
          [t('Вернуть на дорогу','Return to road'),'X'],[t('Звук / пауза','Audio / pause'),'M / Esc'],[t('Скрыть интерфейс','Hide HUD'),'T']])}
        <div>${list(t('Свободный дрифт','Free drift'),[
            [t('Оглядеться','Look around'),t('Тяни по экрану','Drag')],[t('Дистанция камеры','Zoom'),t('Колесо мыши','Mouse wheel')],
            [t('Ручник в свободной езде','Free drive handbrake'),'Shift'],
          [t('Круиз-контроль','Cruise control'),'F'],[t('Изменить скорость','Adjust cruise'),'− / +'],
          [t('Карта','Map'),'N'],[t('Фоторежим','Photo mode'),'Z'],[t('Сначала','Restart'),'R']])}
        <p>${prefs.assist?
          t('На газу поверни и коротко нажми ручник. Сбавь газ, чтобы уменьшить угол. Для перекладки держи руль в другую сторону и добавь газ. Для выхода отпусти руль.',
            'Steer on the gas and tap the handbrake. Ease off to reduce the angle. Hold the opposite direction and add gas to link the next bend. Release steering to exit.'):
          t('На 60–80 км/ч поверни и коротко нажми ручник. Когда задняя ось заскользит, поверни руль в сторону заноса и дозируй газ. Выпрями руль на выходе.',
            'At 60–80 km/h, turn in and tap the handbrake. As the rear slides, countersteer and balance the throttle. Unwind the steering on exit.')}</p>
        <p>${t('V открывает видео с устройства. Потяни за кадр, чтобы сдвинуть его. Ещё раз V ставит видео на паузу.','V opens a video from your device. Drag the picture to move it. Press V again to pause the video.')}</p>
        <p>${t('Для заднего хода остановись, отпусти тормоз и нажми его снова.','For reverse, stop and release the brake, then hold it again.')}</p>
        <p>${t('Круиз удерживает текущую скорость. Повторное нажатие газа или тормоз отключит его.','Cruise holds your current speed. Press the accelerator again or brake to cancel.')}</p>
        </div></div></section>`
    }
    case 'credits':
      return `<section class="sheet credits">${header(t('Авторы','Credits'))}<article>
        <h3>${fullTitle}</h3><p>${t('Автомобили под лицензией CC BY 4.0. Изменены геометрия, оптика, материалы, масштаб и колёса, запечены тени.','Cars under CC BY 4.0. Geometry, optics, materials, scale, wheels and baked shadows adapted.')}</p>
        ${Object.entries(sources).filter(([key])=>key!=='skyline').map(([,s])=>`<p><b>${s.title} · ${s.author}</b><br>${s.source}</p>`).join('')}
        <p>https://creativecommons.org/licenses/by/4.0/</p>
        <p>Poly Haven · CC0 · Greg Zaal, Rob Tuytel, Jarod Guest, Sergej Majboroda, Dimitrios Savva</p>
        <p>${t('Полевые записи','Field recordings')} · CC0 1.0</p>
        ${recordings.credits.map(credit=>`<p>${credit}</p>`).join('')}
        <p>Three.js · Rapier 3D · Physika · meshoptimizer · Unbounded · Golos Text · Roboto Condensed · Noto Sans JP</p>
        <p>${t('Технические характеристики и трассы адаптированы для игры.','Vehicle performance and roads are tuned for gameplay.')}</p></article></section>`
    case 'pause':{
      const ledger=saving?goal.model+' · '+(p.cash>=goal.price?t('Можно купить','Ready to buy'):t('ещё ','need ')+num(goal.price-p.cash)+' ¢'):t('Гараж собран','Garage complete')
      return `<section class="overlay"><div class="dialog"><h2>${t('Пауза','Paused')}</h2>
        ${p.tour&&!trial?`<div class="tour-book">
          <span>${icon('path')}${t('Лучший занос','Best drift')} <b>${num(p.longestDrift)}${t(' м',' m')}</b></span>
          <span>${credit}${ledger}</span>
          <p>${t('Проедь в заносе хотя бы 13 м и выйди без удара. За каждый метр получишь 1 ¢.','Drift 13 m or more and exit cleanly for 1 ¢ per metre.')}</p>
        </div>`:''}
        ${start('resume',t('Продолжить','Resume'))}
        ${p.tour&&!trial?bid('routes',t('Карта Хаконе','Hakone map'),'secondary',icon('map')):''}
        ${bid('recover',t('Вернуть на дорогу','Return to road'),'secondary',icon('retry'))}
        ${p.tour?'':bid('retry',t('Заново','Restart'),'secondary',icon('retry'))}
        <div class="pair">
          ${bid('photo',t('Фото','Photo'),'secondary clip-name',icon('camera'),state.touch?'':'<kbd>Z</kbd>')}
          ${bid('clip',state.clip?t('Сменить видео','Change video'):t('Моё видео','My video'),'secondary clip-name',icon('ad'),state.touch?'':'<kbd>V</kbd>')}
        </div>
        <div class="pair">${bid('settings',t('Настройки','Settings'),'secondary',icon('settings'))}${menu}</div>
      </div>${temp}</section>`
    }
    case 'photo':
      return `<section class="viewfinder">
        <header>${back}<small>${c.make} ${c.model} <i>/</i> ${text(route,1)}</small></header>
        <div class="photo-tools">
          ${key('reset-photo',t('Исходный ракурс','Reset view'),'retry')}
          ${bid('compose',t('Ракурс','Angle'),'secondary')}
          <button class="square" data-act="wider" aria-label="${t('Отдалить','Zoom out')}">−</button>
          <button class="square" data-act="closer" aria-label="${t('Приблизить','Zoom in')}">+</button>
          ${bid('shutter',t('Сохранить','Save'),'primary',icon('camera'))}
        </div>${temp}
      </section>`
    case 'trial':
      return `<section class="overlay"><div class="dialog">
        <small>${t('Тест-драйв завершён','Test drive complete')}</small><h2>${c.make} ${c.model}</h2>
        <p>${p.cash>=c.price?t('Можешь забрать в гараж','Ready for your garage'):t('До покупки осталось ','Still needed ')+num(c.price-p.cash)}</p>
        ${bid('trial-garage',t('В гараж','Garage'),'primary',icon('garage'))}
        ${bid('earn',t('Заработать','Earn credits'),'secondary',icon('flag'))}
        ${menu}</div></section>`
    case 'result': {
      const r=state.result!, prize=state.prize!
      const progress=p.owned.length<fleet.length
      const target=cars[p.goal]
      const end=r.completed?t('Финиш','Finish'):t('Время вышло','Time up')
      const metres=t(' м',' m')
      const targetLabel=route==='pass'?t('В заносе','Drifting'):t('Близкие обгоны','Close passes')
      const progressLabel=route==='pass'?num(r.drift)+' / '+driftGoal+metres:num(r.close)+' / '+closePassGoal
      const objective=r.objective?t('Цель выполнена','Goal met'):
        r.completed&&route==='pass'&&r.drift<driftGoal?
        t('Не хватило ','Short by ')+num(driftGoal-r.drift)+metres:targetLabel
      const line=(k:string,v:string)=>`<div class="line"><span>${k}</span><strong>${v}</strong></div>`
      return `<section class="sheet results">
        <div class="receipt">
        <small>${text(r.route,0)} / ${text(r.route,1)}</small>
        <h2>${r.route==='bay'&&r.completed?r.place+t(' место',['','st','nd','rd'][r.place]+' place'):end}</h2>
        <div class="prize">+ ${cash(prize.total)}</div>
        <div class="summary">
          ${line(t('Время','Time'),chrono(r.time)+(route==='bay'&&prize.record?' ★':''))}
          ${line(t('Очки','Score'),num(r.score)+(route==='night'&&prize.record?' ★':''))}
          ${route==='bay'?line(targetLabel,num(r.close)):`<div class="line objective${r.objective?' met':''}">
            <span>${r.objective?icon('check'):''}${objective}</span><strong>${progressLabel}</strong>
          </div>`}
          ${route==='pass'?line(t('Лучший занос','Best drift'),num(r.bestDrift)+metres):''}
          ${line(t('Макс. скорость','Top speed'),num(r.maxSpeed)+t(' км/ч',' km/h'))}
          ${prize.bonus?line(t('Бонус дня','Daily bonus'),'+ '+num(prize.bonus)):''}
          ${prize.extra?line(t('Бонус за видео','Video bonus'),'+ '+num(prize.earned)):''}
        </div>
        ${prize.record?`<div class="record">${icon('cup')} ${t('Новый рекорд','New record')}</div>`:''}
        </div><div class="continue">
        ${progress?`<button class="goal" data-act="target"><small>${t('Твоя цель','Your goal')} ${icon('next')}</small>
          <h3>${target.make} ${target.model}</h3><div class="progress"><i style="width:${clamp(p.cash/target.price,0,1)*100}%"></i></div>
          <div>${cash(p.cash)} / ${num(target.price)} ${p.cash>=target.price?icon('check'):''}</div></button>`:''}
        ${state.canWatch&&r.completed&&prize.earned>0&&!prize.extra?bid('video',ad,'reward-btn',icon('ad'),cash(prize.earned)):''}
        ${start('retry',t('Ещё заезд','Race again'))}
        <div class="pair">${bid('garage',t('Гараж','Garage'),'secondary',icon('garage'))}${menu}</div>
        </div>${persist}${temp}
      </section>`
    }
    case 'drive': {
      const held=state.touch
      if(p.tour)return `<section class="hud touring ${prefs.minimal?'minimal':''}">
        <div class="corner">
          ${trial?'':key('routes',t('Карта','Map'),'map')}${key('sound',t('Звук','Sound'),prefs.sound?'sound':'mute')+key('camera',t('Камера','Camera'),'camera')+key('pause',t('Пауза','Pause'),'pause')}</div>
        <div class="location"><small id="stat"></small><strong id="mission"></strong></div>
        <div class="driver"><div class="pace"><button class="adjust" data-act="slower" aria-label="${t('Медленнее','Slower')}">−</button>
          <button data-act="cruise" aria-label="${t('Держать скорость','Hold speed')}" id="hold">${icon('wheel')}<span id="limit"></span></button>
          <button class="adjust" data-act="faster" aria-label="${t('Быстрее','Faster')}">+</button></div>
          <span id="gear"></span><strong id="speed">0</strong><small>${t('км/ч','km/h')}</small></div>
        <div id="lesson"></div><div id="earned"></div>
        <div id="arc"><b id="drift-metres"></b><span id="drift-angle"></span></div>
        ${held?`<div class="wheels">${press('left',t('Влево','Left'),'prev')+press('right',t('Вправо','Right'),'next')}</div>
          <div class="pedals">${press('slide',t('Ручник','Handbrake'),'slide','hand')}
          ${press('brake',t('Тормоз','Brake'),'brake')}
          ${press('gas',t('Газ','Throttle'),'gas','accelerate')}</div>`:''}
      </section>`
      return `<section class="hud timed ${prefs.minimal?'minimal':''}">
        <div class="course"><small>${trial?t('Тест-драйв','Test drive'):text(route,0)}</small>
          <strong id="stat"></strong><div id="mission"></div></div>
        <div class="race-line"><div><b id="dist"></b><b id="time"></b></div>
          <div class="progress"><i id="meter"></i></div></div>
        <div class="corner">${key('camera',t('Камера','Camera'),'camera')+key('pause',t('Пауза','Pause'),'pause')}</div>
        <div id="hint"></div><div id="points"></div><div id="chain"></div>
        <div class="gauge">
          <div class="speed"><b id="gear"></b><strong id="speed">0</strong><small>${t('км/ч','km/h')}</small></div>
          <div class="tach"><i id="rev"></i></div>
          <div class="nitrous">${icon('nitro')}<i><b id="fuel"></b></i></div>
        </div>
        ${held?`<div class="wheels">${press('left',t('Влево','Left'),'prev')+press('right',t('Вправо','Right'),'next')}</div>
          <div class="pedals">${press('boost',t('Нитро','Nitro'),'nitro','turbo')}
          ${press('slide',t('Ручник','Handbrake'),'slide')}
          ${press('brake',t('Тормоз','Brake'),'brake')}
          ${press('gas',t('Газ','Throttle'),'gas','accelerate')}</div>`:
          `<div class="key-tips"><kbd>W S</kbd> ${t('газ / тормоз','gas / brake')} <kbd>A D</kbd> ${t('руль','steer')} <kbd>Space</kbd> ${t('ручник','handbrake')} <kbd>Shift</kbd> ${t('нитро','nitro')}</div>`}
      </section>`
    }
  }
}

export class HUD {
  private nodes:Record<string,HTMLElement>={}
  private shown=''
  constructor(root:HTMLElement,private lang:Language,private beginner=true){
    root.querySelectorAll<HTMLElement>('[id]').forEach(n=>this.nodes[n.id]=n)
    const sound=root.querySelector<HTMLElement>('[data-act="sound"]')
    if(sound)this.nodes.sound=sound
  }
  sound(on:boolean){
    if(this.nodes.sound)this.nodes.sound.innerHTML=icon(on?'sound':'mute')
  }
  income(amount:number,point?:Sight,drift=0,record=false){
    const n=this.nodes.earned
    if(!n)return
    const ru=this.lang==='ru'
    const arc=drift?(record?(ru?'Рекорд':'Best'):(ru?'Дрифт':'Drift'))+' '+num(drift)+(ru?' м':' m')+'  ·  ':''
    n.textContent=arc+(point?point.name[ru?0:1]+'  ·  ':'')+'+ '+num(amount)+' ¢'
    n.getAnimations().forEach(a=>a.cancel())
    n.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,offset:.09,transform:'none'},{opacity:1,offset:.78},{opacity:0}],{duration:2600})
  }
  update(d:Drive,trial:boolean,warmup:number,touch:boolean){
    const ru=this.lang==='ru'
    const t=(a:string,b:string)=>ru?a:b
    const id=d.course.id, spec=d.course.spec
    const limit=trial?trialLength:spec.length
    const set=(key:string,txt:string)=>{
      const n=this.nodes[key]
      if(n&&n.textContent!==txt)n.textContent=txt
    }
    const pct=(key:string,v:number)=>{this.nodes[key].style.transform='scaleX('+clamp(v,0,1)+')'}
    set('speed',String(Math.round(d.speed*3.6)))
    set('gear',d.gear<0?'R':String(d.gear))
    const drifting=d.sliding&&d.driftRun>0
    const drift=t('Дрифт ','Drift ')+num(d.driftRun)+t(' м',' m')+'   ·   '+Math.round(Math.abs(d.slip)*180/Math.PI)+'°'
    const lesson=this.beginner&&warmup<=0?firstBend(d,touch,ru):''
    if(d.free){
      const point=d.destination??d.sightseeing
      const cruising=d.motion.cruise
      const status=directions(d,ru)
      set('stat',trial?t('Тест-драйв','Test drive'):status)
      set('mission',trial?num(Math.ceil(Math.max(0,limit-d.odometer)))+t(' м',' m'):status?point?.name[ru?0:1]??'':'')
      set('limit',cruising?num(cruising*3.6):touch?'':'F')
      this.nodes.hold.classList.toggle('active',cruising>0)
      this.nodes.hold.setAttribute('aria-pressed',String(cruising>0))
      ;(this.nodes.hold as HTMLButtonElement).disabled=!cruising&&d.motion.forward<3
      const run=d.driftRun>=1
      this.nodes.arc.classList.toggle('visible',run)
      if(run){
        set('drift-metres',num(d.driftRun)+t(' м',' m'))
        set('drift-angle',Math.round(Math.abs(d.slip)*180/Math.PI)+'°')
      }
      set('lesson',warmup>.1?'':d.waiting?t(touch?'Нажми на газ':'W S   Газ и тормоз     A D   Руль     V   Видео     T   Скрыть интерфейс',touch?'Press the accelerator':'W S   Gas and brake     A D   Steer     V   Video     T   Hide HUD'):
        !touch&&d.atRail&&d.speed<4?t('X   Вернуть на дорогу','X   Recover'):
        lesson||(!touch&&d.odometer<22?t('Тяни мышью для обзора     Пробел   Ручник','Drag to look around     Space   Handbrake'):''))
      return
    }
    const travelled=trial?d.odometer:d.distance
    set('dist',num(Math.ceil(Math.max(0,limit-travelled)))+t(' м',' m'))
    set('time',trial?'':chrono(Math.ceil(d.remaining)).slice(0,-3))
    set('stat',trial?cars[d.car].model:id==='bay'?d.rank+' / 3':num(d.score))
    set('mission',trial?t('Без наград','No rewards'):id==='bay'?t('Финишируй первым','Finish first'):
      id==='night'?num(d.close)+' / '+closePassGoal+t(' близких обгонов',' close passes'):
      num(d.driftMetres)+' / '+driftGoal+t(' м в заносе',' m drift'))
    this.nodes.mission.classList.toggle('met',!trial&&id!=='bay'&&d.objective)
    pct('meter',travelled/limit)
    pct('fuel',d.fuel)
    pct('rev',d.rpm/d.stats.rpm)
    const last=d.events.at(-1)
    const label=last&&d.time-last.at<1.09?tip[last.key][ru?0:1]+(last.qty?'  +'+num(last.qty):''):''
    if(this.shown!==label){
      set('points',label)
      if(label)this.nodes.points.animate([{opacity:.1,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{duration:150})
      this.shown=label
    }
    set('chain',drifting?drift:
      d.combo>1?t('Серия ×','Combo ×')+d.combo:'')
    set('hint',warmup>.05?trial?t('Тест-драйв','Test drive'):labels[id][ru?0:3]:
      !touch&&d.time>2&&(Math.cos(d.yaw)<0||d.atRail&&d.speed<3)?t('X  ·  Вернуть машину','X  ·  Recover'):
      d.speed<3?t(touch?'Нажми на газ':'W  ·  Газ',touch?'Press gas':'W  ·  Gas'):
      trial&&d.time<1.3?trialLength+t(' м без наград',' m · no rewards'):
      lesson?lesson:
      id==='bay'&&d.time<2.6?t('Между конусами — запас нитро','Drive between cones for nitro'):
      id==='night'&&d.time<2.6?t('Обгоняй рядом с машинами','Pass close to traffic'):
      !trial&&spec.length-d.distance<175?t('Финиш','Finish'):'')
  }
}

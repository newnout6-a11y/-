import {lapLength} from './hakone'
import {sights} from './tour'
import {trialLength} from './course'
import {icon,credit} from './icons'
import {perStop,perSection,type Profile} from './profile'
import {canStart,distanceLabel,itinerary,project,traceRoad,type Guide} from './navigation'

const outline=traceRoad()
const image=(id:string)=>new URL(`./media/guide/${id}.webp`,import.meta.url).href
const two=(n:number)=>String(n).padStart(2,'0')

export function guidePage(g:Guide,p:Profile,ru:boolean,trial:boolean){
  const t=(a:string,b:string)=>ru?a:b
  const stop=sights[g.index],here=g.position
  const point=here&&project(here.s)
  const known=canStart(stop,p.visited)
  const seen=p.visited.includes(stop.id)
  const plan=itinerary(stop,here)
  const heading=point&&here?point.bearing+here.yaw*180/Math.PI:0
  const distance=distanceLabel(plan.distance,ru)
  const near=point&&sights.map(p=>project(p.s)).find(a=>Math.hypot(a.x-point.x,a.y-point.y)<7.3)
  const marker=near??point
  const pins=sights.map((place,i)=>{
    const {x,y}=project(place.s)
    const v=p.visited.includes(place.id)
    const current=i===g.index
    const title=place.name[ru?0:1]
    return `<button class="pin${v?' stamped':''}" style="left:${x}%;top:${y}%"
      data-act="stop-${i}" aria-label="${title}" aria-pressed="${current}">
      <b>${v?icon('check'):two(i+1)}</b></button>`
  }).join('')
  const start=trial?t('Тест-драйв','Test drive'):here&&g.target===stop?t('Продолжить','Resume'):known?
    t(here?'Переместиться':'Поехать отсюда',here?'Travel here':'Start here'):
    t(here?'Проложить путь':'Поехать сюда',here?'Set destination':'Drive here')
  const caption=trial?trialLength+t(' м на выбранной машине',' m in the selected car'):
    seen?t('Остановка открыта','Stop unlocked'):stop.id==='pass'?
    t('Свободная езда','Free drive')+' · '+credit+perSection+t(' за 500 м',' per 500 m'):
    t('Остановись на парковке','Pull into the parking bay')+' · '+credit+'+'+perStop
  const trail=known||!plan.distance?'':`<path class="trail" d="${traceRoad(plan.departure.s,plan.distance,plan.sign)}"/>`
  return `<div class="atlas">
      <div class="relief">
        <svg viewBox="0 0 1000 1000" aria-hidden="true">
          <path class="casing" d="${outline}Z"/><path class="road" d="${outline}Z"/>${trail}
        </svg>
        <div class="lake-label"><small lang="ja">芦ノ湖</small>${t('Озеро Аси','Lake Ashi')}</div>
        <div class="north" aria-hidden="true">N<svg viewBox="0 0 20 32"><path d="M10 1 2 30l8-6 8 6Z"/><path fill="#eeeada" d="M10 7v15l5 4Z"/></svg></div>
        ${pins}
        ${marker?`<span class="position${near?' at-pin':''}" style="top:${marker.y}%;left:${marker.x}%;--bearing:${heading}deg"><svg viewBox="0 0 24 24"><path d="M12 2 3 22l9-4 9 4Z"/></svg></span>`:''}
      </div>
      <div class="atlas-key"><strong>${distanceLabel(lapLength,ru)}</strong>
        <span>${t('Открыто','Visited')} <b>${p.visited.length} / ${sights.length}</b></span></div>
    </div>
    <div class="postcard" style="background-image:url('${image(stop.id)}')">
      <div class="place">
        <div class="caption-row">
          <span class="number">${two(g.index+1)}</span><span lang="ja">${stop.jp}</span>
          <div class="turn-page">
            <button aria-label="${t('Предыдущая остановка','Previous stop')}" data-act="guide-prev">${icon('prev')}</button>
            <button aria-label="${t('Следующая остановка','Next stop')}" data-act="guide-next">${icon('next')}</button>
          </div>
        </div>
        <h3>${stop.name[ru?0:1]}</h3>
        <div class="stop-status">${seen&&!trial?icon('check'):''}${caption}</div>
        <div class="place-actions">
          <button data-act="waypoint" class="primary"><span>${start}</span>
          ${!known&&!trial&&plan.distance>0?`<span class="how-far">${distance}</span>`:''}${icon('arrow')}</button>
          ${known&&here&&!trial&&plan.distance>0&&g.target!==stop?`<button class="map-drive" data-act="navigate">${icon('path')}${t('Проложить путь','Directions')} · ${distance}</button>`:''}
          ${here&&g.target===stop?`<button data-act="cancel-nav" class="map-drive">${t('Убрать цель','Clear destination')}</button>`:''}
        </div>
      </div>
    </div>`
}

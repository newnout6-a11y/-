import { cars, fleet, stock, wheels, type Livery, type CarId } from './cars'
import { courses,type Route,clamp } from './course'
import {sights,type Sight} from './tour'
import type { Drive,Result } from './drive'
import {mixer,type Mixer} from './acoustics'

export const saveKey='tokyo.driving.v1'
type RecordBook={score:number,drift:number,close:number,time:number,starts:number,finishes:number,wins:number}
export interface Prize {
  id:number;base:number;bonus:number;earned:number;extra:boolean;record:boolean;total:number
}
export type Prefs=Mixer&{quality:number;view:number;lights:boolean;assist:boolean;minimal:boolean;dawn:boolean}
export const perStop=180
export const perSection=100
export const interval=500
export interface Profile {
  version:1; cash:number; owned:CarId[]; selected:CarId; route:Route;
  goal:CarId; livery:Record<CarId,Livery>; records:Record<Route,RecordBook>;
  day:string; stamps:Route[]; prefs:Prefs; sequence:number; rewarded:number; pending:number;
  trials:number; ads:number; distance:number
  tour:boolean;driven:number;visited:string[];outings:number;photos:number
  cleanDrift:number;longestDrift:number
}
type Store=Pick<Storage,'getItem'|'setItem'>
const routes=Object.keys(courses) as Route[]
const integer=(x:unknown,max=1e9)=>typeof x==='number'&&Number.isFinite(x)?clamp(Math.floor(x),0,max):0
const bool=(x:unknown,fallback:boolean)=>typeof x==='boolean'?x:fallback
function choices<K extends string,T>(keys:K[],f:(key:K)=>T):Record<K,T>{
  return Object.fromEntries(keys.map(key=>[key,f(key)])) as Record<K,T>
}
export function dayKey(d=new Date()){
  // Daily challenges reset at midnight in Tokyo.
  return new Date(d.getTime()+9*3600000).toISOString().slice(0,10)
}
function livery(id:CarId,raw?:Partial<Livery>):Livery{
  return {paint:typeof raw?.paint==='number'?integer(raw.paint,0xffffff):stock(id).paint,
    rim:raw?.rim===undefined?stock(id).rim:integer(raw.rim,wheels.length-1),
    satin:bool(raw?.satin,false),spokes:bool(raw?.spokes,false)&&id!=='r34'}
}
export function restore(s:Partial<Profile>={},day=dayKey()):Profile{
  const owned=fleet.filter(id=>cars[id].price===0 || Array.isArray(s.owned)&&s.owned.includes(id))
  const prefs=s.prefs
  return {
    version:1,cash:integer(s.cash),owned,
    goal:s.goal&&fleet.includes(s.goal)&&!owned.includes(s.goal)?s.goal:fleet.find(id=>!owned.includes(id))??'r34',
    selected:s.selected&&owned.includes(s.selected)?s.selected:'r34',
    tour:s.tour!==false,
    route:s.tour===false&&s.route&&routes.includes(s.route)?s.route:'pass',
    driven:integer(s.driven),outings:integer(s.outings),photos:integer(s.photos),
    cleanDrift:integer(s.cleanDrift),longestDrift:integer(s.longestDrift,integer(s.cleanDrift)),
    visited:sights.filter(v=>Array.isArray(s.visited)&&s.visited.includes(v.id)).map(v=>v.id),
    livery:choices(fleet,id=>livery(id,s.livery?.[id])),
    records:choices(routes,k=>{
      const r=s.records?.[k]
      return {score:integer(r?.score),drift:integer(r?.drift),time:integer(r?.time),
        close:integer(r?.close),starts:integer(r?.starts),finishes:integer(r?.finishes),wins:integer(r?.wins)}
    }),
    day,stamps:day===s.day&&Array.isArray(s.stamps)?routes.filter(id=>s.stamps!.includes(id)):[],
    prefs:{...mixer(prefs),
      dawn:bool(prefs?.dawn,true),
      quality:prefs?.quality===undefined?1:integer(prefs.quality,2),view:integer(prefs?.view,2),
      lights:bool(prefs?.lights,true),assist:bool(prefs?.assist,true),minimal:bool(prefs?.minimal,false)},
    sequence:integer(s.sequence),rewarded:integer(s.rewarded),pending:0,
    trials:integer(s.trials),ads:integer(s.ads),distance:integer(s.distance)
  }
}

export class Garage {
  data:Profile
  persisted=false
  private credited=new WeakMap<Drive,{distance:number;drift:number}>()
  constructor(private store?:Store,today=dayKey()){
    let raw:Partial<Profile>={}
    try{
      const file=store?.getItem(saveKey)
      if(file)raw=JSON.parse(file)??{}
    }catch{/* Browsers can deny all storage in a sandboxed iframe. */}
    this.data=restore(raw,today)
    this.save()
  }
  save(){
    try{
      this.store?.setItem(saveKey,JSON.stringify(this.data))
      this.persisted=!!this.store
    }catch{this.persisted=false}
  }
  select(id:CarId){
    if(!this.data.owned.includes(id))return false
    this.data.selected=id;this.save()
    return true
  }
  chooseGoal(id:CarId){
    if(this.data.owned.includes(id))return
    this.data.goal=id;this.save()
  }
  purchase(id:CarId){
    const s=this.data
    const price=cars[id].price
    if(s.owned.includes(id)||s.cash<price)return false
    s.cash-=price
    s.owned.push(id)
    if(s.goal===id)s.goal=fleet.find(n=>!s.owned.includes(n))??id
    return this.select(id)
  }
  customize(id:CarId,look:Livery){
    if(!this.data.owned.includes(id))return
    this.data.livery[id]=livery(id,look)
    this.save()
  }
  start(route:Route,trial:boolean,tour=false){
    const s=this.data
    s.pending=0
    if(trial)s.trials++
    else if(tour)s.outings++
    else s.records[route].starts++
    this.save()
  }
  // Distance belongs to the whole collection. The last part of a kilometre
  // carries across car changes and sessions. No reward for loading a landmark.
  travel(metres:number,stop?:Sight,drift=0,longest=0){
    const s=this.data
    const before=Math.floor(s.driven/interval)
    const amount=integer(metres)
    s.driven+=amount;s.distance+=amount
    const clean=integer(drift)
    s.cleanDrift+=clean
    s.longestDrift=Math.max(s.longestDrift,integer(longest,clean))
    let earned=(Math.floor(s.driven/interval)-before)*perSection+clean
    if(stop&&sights.includes(stop)&&!s.visited.includes(stop.id)){
      s.visited.push(stop.id)
      earned+=perStop
    }
    s.cash+=earned
    if(amount||earned)this.save()
    return earned
  }
  // Only bank a slide after a controlled exit. Repeated pauses, a photo
  // stop or returning to the map cannot collect the same distance twice.
  deposit(d:Drive,trial:boolean,flush=false){
    if(!d.free||trial)return
    let paid=this.credited.get(d)
    if(!paid){
      paid={distance:0,drift:0}
      this.credited.set(d,paid)
    }
    const metres=Math.floor(d.odometer-paid.distance)
    const drift=d.cleanDrift-paid.drift
    const point=d.discovered
    if(!flush&&!point&&!drift&&metres<50)return
    const stop=point&&!this.data.visited.includes(point.id)?point:undefined
    const record=d.bestClean>this.data.longestDrift
    const amount=this.travel(metres,stop,drift,d.bestClean)
    paid.distance+=metres;paid.drift+=drift
    d.discovered=undefined
    if(amount)return {amount,stop,drift,record}
  }
  settle(r:Result,today=dayKey()):Prize{
    const s=this.data,record=s.records[r.route]
    if(today!==s.day){s.stamps=[];s.day=today}
    const daily=r.completed&&r.objective&&!s.stamps.includes(r.route)
    if(daily)s.stamps.push(r.route)
    const time=Math.round(r.time*1000)
    const best=r.completed&&(r.route==='pass'?r.drift>record.drift:
      r.route==='bay'?(!record.time||time<record.time):r.score>record.score)
    if(r.completed){
      record.score=Math.max(record.score,r.score)
      record.close=Math.max(record.close,r.close)
      record.drift=Math.max(record.drift,r.drift)
      record.time=record.time?Math.min(record.time,time):time
      record.finishes++
      if(r.objective)record.wins++
    }
    s.distance+=r.distance
    const style=r.route==='night'?r.close*36:r.route==='pass'?r.drift*.44:r.place===1?460:r.place===2?210:80
    const earned=!r.active?0:r.completed?Math.round(330+Math.min(640,style)+r.gates*26+Math.min(170,r.combo*16)):
      Math.floor(Math.min(125,(r.close*12+r.drift*.1+r.gates*9)))
    const bonus=daily?400:0
    const total=earned+bonus
    s.cash+=total
    s.sequence++
    s.pending=r.completed?total:0
    this.save()
    return {id:s.sequence,base:earned,bonus,earned:total,total,extra:false,record:best}
  }
  // Ad callbacks can be repeated, arrive late, or fire after a retry. The
  // amount belongs to the current saved result and cannot come from the UI.
  double(prize:Prize){
    const s=this.data
    if(prize.id!==s.sequence||prize.id<=s.rewarded||s.pending===0||prize.extra)return false
    s.cash+=s.pending
    prize.total+=s.pending
    s.rewarded=prize.id
    s.ads++
    prize.extra=true
    s.pending=0
    this.save()
    return true
  }
}

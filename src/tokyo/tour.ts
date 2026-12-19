import { lap,lapLength } from './hakone'

export type Sight={s:number;side:-1|1;apron:number;name:[string,string];jp:string;id:string;view:number}
export const sights:Sight[]=[
  {s:0,side:1,apron:3.8,id:'pass',name:['Перевал Хаконе','Hakone Pass'],jp:'箱根峠',view:2.63},
  {s:930,side:1,apron:6.4,id:'falls',name:['Роща у водопада','Cascade Grove'],jp:'滝の森',view:1.439},
  {s:2210,side:-1,apron:7.8,id:'tea',name:['Чайная на спуске','The Tea House'],jp:'峠の茶屋',view:-1.995},
  {s:3060,side:1,apron:6.8,id:'lake',name:['Озеро Аси','Lake Ashi'],jp:'芦ノ湖',view:1.328},
  {s:4230,side:1,apron:6.5,id:'pier',name:['Лодочная станция','Boat Landing'],jp:'元箱根港',view:1.481},
  {s:5280,side:-1,apron:7.1,id:'cedars',name:['Дорога кедров','Cedar Avenue'],jp:'杉並木',view:-1.64},
  {s:6550,side:1,apron:7.6,id:'sky',name:['Высокий луг','Silver Grass Ridge'],jp:'仙石原',view:1.31},
  {s:7570,side:-1,apron:6.8,id:'fuji',name:['Вид на Фудзи','Fuji Lookout'],jp:'三国峠',view:-2.418},
  {s:8850,side:-1,apron:8.6,id:'workshop',name:['Горная мастерская','Ridge Workshop'],jp:'峠の工房',view:-1.912}
]

export const rollingBridge=[479,662] as const
export const tunnel=[6870,7170] as const
export function along(s:number,to:number){
  return lap(s-to+lapLength*.5)-lapLength*.5
}
export function closestSight(s:number){
  let best=sights[0],dist=Infinity
  for(const point of sights){
    const d=Math.abs(along(s,point.s))
    if(d<dist){dist=d;best=point}
  }
  return best
}
export const baseEdge=5.02
export function parking(s:number,side:number){
  const place=closestSight(s)
  if(side!==place.side)return 0
  const d=Math.abs(along(s,place.s))
  const t=Math.min(1,Math.max(0,(56-d)/34))
  return t*t*(3-2*t)*place.apron
}
export function roadEdge(s:number,side:number){return baseEdge+parking(s,side)}
export function parkedAt(s:number,x:number,speed:number){
  const point=closestSight(s)
  return Math.abs(along(s,point.s))<29&&x*point.side>4.04&&speed<1.4?point:undefined
}
export function inTunnel(s:number){
  const x=lap(s)
  return x>tunnel[0]&&x<tunnel[1]
}

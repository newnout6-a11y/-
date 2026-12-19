import type {CarId} from './cars'
import {clamp,smooth,type Route} from './course'
import {along,sights,tunnel} from './tour'

export const channels=['volume','motor','road','effects'] as const
export type Channel=typeof channels[number]
export type Mixer=Record<Channel,number>&{sound:boolean}
export const defaults:Mixer={sound:true,volume:.4,motor:.78,road:.72,effects:.4}
export function mixer(input?:Partial<Mixer>):Mixer{
  const result={...defaults}
  if(typeof input?.sound==='boolean')result.sound=input.sound
  for(const key of channels){
    const x=input?.[key]
    if(typeof x==='number'&&Number.isFinite(x))result[key]=clamp(x,0,1)
  }
  return result
}

/** Layers crossfade in power. Frequencies track the drivetrain even when
 * coasting. Throttle changes the intake sound and harmonics independently. */
const profiles={
  r34:    ['six',805,2050,5680,1.07],
  bmw:    ['six',768,1860,5420,1.21],
  supra:  ['six',862,2210,6110,.92],
  italia: ['idle',756,1800,4590,1.47],
  mustang:['idle',903,2170,5320,.84],
  lada:   ['four2',1060,2560,7010,.78],
} as const
export function engineLayers(id:CarId,engineSpeed:number,demand:number){
  const [sample,low,mid,top,brightness]=profiles[id]
  const rpm=clamp(engineSpeed,600,9600)
  const load=clamp(demand,0,1)
  const takeup=smooth((rpm-890)/960)
  const power=smooth((rpm-2250+load*390)/1970)
  const volume=(.21+.45*load+.14*smooth((rpm-850)/4100))
  const layers=[
    {sample,gain:volume*Math.sqrt(1-takeup),rate:clamp(rpm/low,.5,2.25)},
    {sample:'impala',gain:volume*Math.sqrt(takeup*(1-power)),rate:clamp(rpm/mid,.46,2.4)},
    {sample:'v8',gain:volume*Math.sqrt(power)*.78,rate:clamp(rpm/top,.31,2.1)}
  ] as const
  return {layers,cutoff:brightness*(440+rpm*.221+load*1340)}
}

const falls=sights.find(p=>p.id==='falls')!
const lake=sights.find(p=>p.id==='lake')!
const pier=sights.find(p=>p.id==='pier')!
export function roadside(route:Route,s:number,offset:number,speed:number,yaw:number){
  if(route!=='pass')return {echo:0,water:0,birds:0,pan:0}
  const distance=(target:number)=>Math.abs(along(s,target))
  const motion=smooth(speed/21)
  const echo=smooth(((tunnel[1]-tunnel[0])*.5+9-distance((tunnel[0]+tunnel[1])*.5))/20)
  const cascade=(1-smooth((distance(falls.s)-9)/69))*(.71+.29*smooth(offset*falls.side/6))
  const shore=1-smooth((Math.min(distance(lake.s),distance(pier.s))-13)/147)
  const water=(.32*cascade+.087*shore)*(1-motion*.72)
  const birds=(.094-.087*motion)*(1-echo)*(1-.69*cascade)*(1-.4*shore)
  const pan=.62*Math.cos(yaw)*(cascade>.01?falls.side:lake.side)
  return {echo,water,birds,pan}
}

// Request non-exclusive playback on supporting browsers. Do not touch
// playback controls, media keys or any other app's audio.
export function allowOtherAudio(nav:Navigator){
  try{
    const session=(nav as Navigator&{audioSession?:{type:string}}).audioSession
    if(session)session.type='ambient'
  }catch{/* Optional browser API. */}
}

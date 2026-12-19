import {lap,lapLength,ribbon} from '../hakone'
import type {Shape} from './batch'
import type {Caldera} from './terrain'
import type {Section} from './forest'
import type {Seed,Specimen,Models} from './stand'

export type PassData=Pick<Caldera,'grid'|'props'|'workshop'>&Models
export type Planting={seeds:Seed[];objects:Specimen[];detail:number}
export type Request={init:PassData}|{id:number;start:number}|{id:number;planting:Planting}

const windows=new Map<number,Set<number>>()
// Opposite sides of a hairpin can be only 118 m apart but over 500 m
// apart along the ribbon. Include nearby spans across the valley as well.
export function passWindow(tile:number):ReadonlySet<number>{
  const centre=lap(tile*100)/100
  const cached=windows.get(centre)
  if(cached)return cached
  const visible=new Set<number>()
  for(let i=centre-4;i<=centre+4;i++)visible.add(lap(i*100)/100)
  for(let other=0;other<lapLength/100;other++){
    if(visible.has(other))continue
    // 25 m spacing bounds the combined sampling error by 25 m.
    for(let i=0;i<=100&&!visible.has(other);i+=25)for(let j=0;j<=100;j+=25){
      const a=ribbon[lap(centre*100+i)],b=ribbon[lap(other*100+j)]
      if((a.x-b.x)**2+(a.z-b.z)**2<=355**2){visible.add(other);break}
    }
  }
  windows.set(centre,visible)
  return visible
}

export function neighbours(tile:number){
  const current=passWindow(tile)
  const adjacent=new Set([...passWindow(tile+1),...passWindow(tile-1)])
  return [...adjacent].filter(i=>!current.has(i)).map(i=>i*100)
}

type Slot<T>={value?:T}
export class Approach {
  private worker?:Worker
  private jobs=new Map<number,Slot<Section|Shape[]>>()
  private sequence=0
  private next=new Map<number,Slot<Section>>()
  constructor(land:Caldera){
    try{
      const worker=this.worker=new Worker(new URL('./roadWorker.ts',import.meta.url),{type:'module'})
      worker.onmessage=({data}:{data:{id:number;value:Section|Shape[]}})=>{
        const job=this.jobs.get(data.id)
        if(job)job.value=data.value
        this.jobs.delete(data.id)
      }
      worker.onerror=()=>this.dispose()
      const {grid,props,workshop,trees:{models,specimens}}=land
      // Clone only the immutable input tables once. Generated geometry travels
      // back by transfer, leaving its typed buffers immediately usable by WebGL.
      worker.postMessage({init:{grid,props,workshop,models,specimens}} satisfies Request)
    }catch{this.dispose()} // No worker support: build on demand with the same functions.
  }
  private post<T extends Section|Shape[]>(job:{start:number}|{planting:Planting}){
    const slot:Slot<T>={}
    if(this.worker){
      const id=++this.sequence
      this.jobs.set(id,slot)
      this.worker.postMessage({id,...job} satisfies Request)
    }
    return slot
  }
  anticipate(tile:number,resident:ReadonlyMap<number,unknown>){
    if(!this.worker)return
    const wanted=neighbours(tile).filter(start=>!resident.has(start/100))
    for(const key of this.next.keys())if(!wanted.includes(key))this.next.delete(key)
    for(const start of wanted)if(!this.next.has(start))this.next.set(start,this.post<Section>({start}))
  }
  take(start:number){return this.next.get(start)?.value}
  grow(planting:Planting){return this.post<Shape[]>({planting})}
  dispose(){
    this.worker?.terminate()
    this.worker=undefined
    this.next.clear()
    this.jobs.clear()
  }
}

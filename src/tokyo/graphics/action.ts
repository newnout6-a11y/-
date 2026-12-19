import { Group, Mesh, Points } from 'three'
import { Course } from '../course'
import { Atmospherics } from './smoke'
import { civilians, type Vehicle } from '../cars'
import type { Drive, Rival } from '../drive'
import { Batch, type Materials } from './batch'
import { vehicle, type CarAsset } from './assets'
import { Automobile } from './automobile'
import { still } from '../vehicle'
import {RoadObjects} from './roadObjects'
import {TyreMarks} from './tyreMarks'
import type { World } from './stage'
import {wheel,wheelCentre} from './port'
import {Commuter} from './railway'

function arch(mat:Materials){
  const b=new Batch()
  // Paint stays on the road. The two cones are independent bodies.
  for(const side of [-1,1]){
    for(let j=0;j<3;j++){
      const d=.85+j*1.44
      b.face([0,.012,d],[side*1.28,.012,d+.52],[side*1.28,.012,d+.77],[0,.012,d+.255],0xf2d790,58)
    }
  }
  return b.make(mat,true)
}

const pose=(course:Course,g:Group,s:number,x:number,y:number)=>{
  const p=course.at(s,x)
  g.position.set(p.x,p.y+y,p.z)
  g.rotation.set(p.pitch,-p.heading,0,'YXZ')
}
function clearGroup(g:Group){
  g.traverse(o=>{if(o instanceof Mesh||o instanceof Points)o.geometry.dispose()})
  g.removeFromParent()
}

export class Action {
  private readonly pool=new Map<Vehicle,Automobile[]>()
  private readonly available=new Map<Vehicle,CarAsset>()
  private readonly train?:Commuter
  private readonly ferris?:Group
  private readonly atmosphere:Atmospherics
  private readonly objects:RoadObjects
  private readonly rubber=new TyreMarks()
  private readonly markers:Group[]
  private readonly world:World
  private alive=true
  private loaded?:Promise<void>
  constructor(world:World){
    this.world=world
    if(world.course.id==='night'){
      this.train=new Commuter(world.materials,world.course)
      world.scene.add(this.train.group)
    }
    if(world.course.id==='bay'){
      const ring=new Batch()
      wheel(ring)
      this.ferris=ring.make(world.materials,true)
      this.ferris.position.set(...wheelCentre)
      world.scene.add(this.ferris)
    }
    this.objects=new RoadObjects(world.materials,world.vehicles)
    world.vehicles.add(this.rubber.object)
    const m=arch(world.materials)
    this.markers=[m,m.clone(),m.clone()]
    this.atmosphere=new Atmospherics(world.light)
    for(const g of this.markers){world.scene.add(g);g.visible=false}
    world.vehicles.add(this.atmosphere.object)
    this.atmosphere.object.visible=false
  }
  prepare(vehicles?:Rival[]){
    const ids=this.world.course.id==='night'?civilians:Array.from(new Set(vehicles?.map(v=>v.id)))
    if(this.world.course.id==='bay')this.loaded=undefined
    if(!this.loaded)this.loaded=Promise.all(ids.map(async id=>{
      if(this.available.has(id))return
      const asset=await vehicle(id)
      if(this.alive)this.available.set(id,asset)
    })).then(()=>{}).catch(e=>{this.loaded=undefined;throw e})
    return this.loaded
  }
  private place(r:Rival,slot:number){
    const {light,course}=this.world
    const asset=this.available.get(r.id)
    if(!asset)return
    const list=this.pool.get(r.id)??[]
    if(!list[slot]){
      list[slot]=new Automobile(r.id,asset,light,r.color)
      this.pool.set(r.id,list)
      this.world.vehicles.add(list[slot].root)
    }
    const car=list[slot]
    car.material.uniforms.paint.value.set((r.color>>16)/255,((r.color>>8)&255)/255,(r.color&255)/255)
    this.world.traffic.push(car)
    car.pose(course.at(r.distance,r.offset),r.yaw,{...still,spin:r.spin,steer:r.steer,heave:r.heave,signal:r.signal,brake:r.brake})
  }
  update(t:number,d?:Drive){
    const course=this.world.course
    const s=d?.distance??0
    this.train?.update(s,t)
    if(this.ferris){
      this.ferris.visible=s<910
      this.ferris.rotation.set(0,.6435,t*.017,'YXZ')
    }
    const counters=new Map<Vehicle,number>()
    this.world.traffic.length=0
    for(const list of this.pool.values())for(const car of list)car.root.visible=false
    for(const marker of this.markers)marker.visible=false
    this.world.sides.setDamage(d?.contacts.guards)
    this.objects.update(d)
    this.rubber.update(d)
    this.atmosphere.update(t,d)
    if(!d)return
    for(const v of d.vehicles){
      const z=v.distance-s
      if(z< -85||z>342)continue
      const slot=counters.get(v.id)??0
      counters.set(v.id,slot+1)
      this.place(v,slot)
    }
    let count=0
    for(const g of d.gates){
      if(g.collected||g.expired||g.s-s>270||g.s-s<0||count>=3)continue
      const obj=this.markers[count++]
      obj.visible=true
      pose(course,obj,g.s,g.x,.008)
      obj.scale.y=1
    }
  }
  dispose(){
    this.alive=false
    this.pool.forEach(list=>list.forEach(v=>v.dispose()))
    this.train?.dispose()
    if(this.ferris)clearGroup(this.ferris)
    this.objects.dispose()
    this.rubber.dispose()
    clearGroup(this.markers[0])
    this.markers.slice(1).forEach(g=>g.removeFromParent())
    const p=this.atmosphere.object
    p.geometry.dispose();p.material.dispose();p.removeFromParent()
  }
}

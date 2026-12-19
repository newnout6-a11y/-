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

function rapid(mat:Materials){
  const b=new Batch()
  // A passing commuter train. The nose, stripe, side doors, roof boxes and
  // rows of cabin lights share one moving mesh and a small halo pass.
  for(let i=0;i<5;i++){
    const z=i*17
    b.box([0,1.83,z],2.94,3.18,16.73,0xe1eff2,0,10)
    b.box([0,3.47,z],2.82,.29,16.67,0x939fa9)
    b.box([0,3.71,z],2.06,.27,7.9,0x667280,0,11)
    b.box([0,.78,z],3.01,.36,16.77,0xff4731,0,48)
    b.box([0,1.1,z],3.01,.085,16.77,0xffb44f,0,48)
    b.box([0,.24,z],2.36,.45,14.95,0x181b25)
    for(const side of [-1,1]){
      const x=1.49*side
      for(let j=0;j<12;j++){
        const s=z-7.4+j*1.35
        if(j===1||j===5||j===10)b.box([x,1.86,s],.12,2.86,1.32,0x8d98a4,0,11)
        b.box([x*1.056,2.31,s],.1,1.12,1.18,0x202738)
        b.box([x*1.073,2.31,s],.083,.94,1.03,j%4?0xf8efd1:0x94cdec,0,48,1,.85)
        if((j+i)%3===0)b.box([x*1.095,2.01,s],.053,.45,.41,0x25283a)
      }
    }
    b.box([0,2.21,z-8.41],2.84,1.69,.15,0x151d2c)
    for(const side of [-1,1])b.lamp([1.07*side,.96,z-8.66],0xc1e8ff,3.8,1.35)
  }
  return b.make(mat,true)
}

function jet(mat:Materials){
  const b=new Batch()
  b.box([0,0,0],1.2,1.04,9.1,0xe1e8ee)
  b.box([0,.06,-4.68],.86,.81,1,0xa8bccb)
  b.box([0,.08,-5.26],.54,.49,.45,0xddecf8)
  b.box([0,.05,-4.3],1.22,.32,.69,0x17323f)
  b.bar([0,.37,3.22],[0,2.5,4.87],.61,0xe5361b)
  for(const i of [-1,1]){
    b.bar([0,0,-.9],[6.27*i,0,1.45],.65,0xf1f2f4)
    b.bar([0,.26,3.4],[2.45*i,.26,4.2],.33,0xf1f2f4)
    b.bar([2.67*i,-.54,-1.13],[2.67*i,-.54,.26],.73,0xc2c8cf)
    b.lamp([6.24*i,.28,1.44],i>0?0x00ff71:0xff2c10,-4,1.2)
  }
  return b.make(mat,true)
}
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
  private readonly train?:Group
  private readonly plane?:Group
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
      this.train=rapid(world.materials)
      world.scene.add(this.train)
    }
    if(world.course.id==='bay'){
      this.plane=jet(world.materials)
      world.scene.add(this.plane)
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
    if(this.train){
      const u=d?((s+152)%600<368?Math.floor((s+152)/600)*600+38+(s%600)*.38:-130):-109+(t*13.6)%218
      this.train.visible=!d||(u>s-88&&u<s+250)
      pose(course,this.train,u,22+4*Math.sin(u/84),1.67+1.35*Math.sin(u/90))
    }
    if(this.plane){
      const a=course.at(s+147)
      this.plane.position.set(a.x+Math.sin(t*.26)*132,a.y+38,a.z)
      this.plane.rotation.set(.106,Math.PI*-.54,.07)
      this.plane.scale.setScalar(2.45)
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
    if(this.train)clearGroup(this.train)
    if(this.plane)clearGroup(this.plane)
    this.objects.dispose()
    this.rubber.dispose()
    clearGroup(this.markers[0])
    this.markers.slice(1).forEach(g=>g.removeFromParent())
    const p=this.atmosphere.object
    p.geometry.dispose();p.material.dispose();p.removeFromParent()
  }
}

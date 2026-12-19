import { lap } from '../hakone'
import { Course } from '../course'
import { Batch } from './batch'
import type { Materials,PackedBatch } from './batch'
import { Group, BufferGeometry, Mesh, Points } from 'three'
import { gantry,motorway,panorama } from './metropolis'
import {suspension,seaLevel} from './landmarks'
import {portBlocks,wheelBase} from './port'
import type {Caldera} from './terrain'
import {RoadTrees} from './grove'
import { makeSection } from './forest'
import {Approach,neighbours,passWindow} from './approach'
import type {Guardrails} from '../physics/guardrails'
import {guardTile} from './guardrails'

function dispose(g:Group){
  g.traverse(o=>{if(o instanceof Mesh||o instanceof Points)(o.geometry as BufferGeometry).dispose()})
  g.removeFromParent()
}

/** Only a small moving neighbourhood of the course needs to be resident. */
export class Expressway {
  readonly group=new Group()
  private sections=new Map<number,Group>()
  private rails=new Map<number,Group>()
  private damage?:Guardrails
  private revision=0
  private landmark:Group
  private trees?:RoadTrees
  private approach?:Approach
  private harbour?:Group
  private last=-10000
  constructor(private course:Course,private mat:Materials,private land?:Caldera){
    const b=new Batch()
    if(land){
      this.approach=new Approach(land)
      this.trees=new RoadTrees(this.group,this.mat,land.trees,this.approach)
    }
    if(course.id==='night')panorama(b,course)
    gantry(b,course,course.spec.length,true)
    this.landmark=b.make(mat)
    this.group.add(this.landmark)
    if(course.id==='bay'){
      const sea=new Batch()
      sea.face([-2900,seaLevel,2800],[2900,seaLevel,2800],[2900,seaLevel,-5700],[-2900,seaLevel,-5700],0xffffff,49)
      const water=sea.make(mat,true)
      water.traverse(o=>{if(o instanceof Mesh)o.layers.enable(5)})
      this.harbour=new Group()
      const bridge=new Batch()
      suspension(bridge,course)
      wheelBase(bridge)
      this.harbour.add(water,bridge.make(mat))
      for(const coast of portBlocks(course))this.harbour.add(coast.make(mat))
      this.group.add(this.harbour)
    }
    this.update(0,true)
  }
  private installRails(i:number,intact?:PackedBatch){
    const old=this.rails.get(i)
    if(old)dispose(old)
    const damaged=this.damage?.version(i*100)
    const g=intact&&!damaged?Batch.mount(intact,this.mat):guardTile(this.course,i*100,this.damage).make(this.mat)
    g.name=damaged?'damaged guardrail':'guardrail'
    this.rails.set(i,g)
    this.sections.get(i)!.add(g)
  }
  setDamage(next?:Guardrails){
    const revision=next?.revision??0
    if(this.damage===next&&this.revision===revision)return
    const reset=next!==this.damage
    for(const i of this.sections.keys()){
      const changed=next?.version(i*100)??0
      const old=this.rails.get(i)!
      if(reset?changed||old.name==='damaged guardrail':changed>this.revision){
        this.damage=next
        this.installRails(i)
      }
    }
    this.damage=next
    this.revision=revision
  }
  update(s:number,showroom:boolean,free=false){
    const loop=this.course.id==='pass'
    const tile=Math.floor((loop?lap(s):s)/100)
    const key=tile+(showroom?500:0)+(free?1000:0)
    if(this.last===key){this.trees?.refresh(s);return}
    this.last=key
    this.landmark.visible=!free&&(s<440||s>this.course.spec.length-450)
    const bay=this.course.id==='bay'
    const wanted=new Set<number>(loop?passWindow(tile):undefined)
    if(!loop){
      const first=Math.max(-3,tile-(bay?6:showroom?3:2))
      // Beyond the road the course sampler clamps to a single point.
      // Do not pile the last few spans of bridge and lamps on top of it.
      const last=Math.min(tile+(bay?9:4),Math.ceil(this.course.pavementEnd/100)-1)
      for(let i=first;i<=last;i++)wanted.add(i)
    }
    // Retain the outgoing span until the next boundary. A brief reverse or
    // rebound across the seam must not rebuild and re-upload either side.
    if(loop)for(const start of neighbours(tile))if(this.sections.has(start/100))wanted.add(start/100)
    for(const [index,g] of this.sections){
      if(!wanted.has(index)){
        dispose(g);this.sections.delete(index);this.rails.delete(index)
        for(let j=0;j<4;j++)this.trees?.release(index*100+25*j)
      }
    }
    for(const i of wanted){
      if(this.sections.has(i)) continue
      const start=i*100
      const {course}=this
      let g:Group,rail:PackedBatch|undefined
      if(course.id==='pass'){
        const section=this.approach!.take(start)??makeSection(course,start,this.land!)
        g=Batch.mount(section.ground,this.mat)
        rail=section.rail
        for(let j=0;j<4;j++)this.trees!.set(start+j*25,section.seeds[j],section.objects[j])
      }else{
        const b=new Batch()
        motorway(b,course,start)
        g=b.make(this.mat)
      }
      this.group.add(g)
      this.sections.set(i,g)
      this.installRails(i,rail)
    }
    this.approach?.anticipate(tile,this.sections)
    this.trees?.refresh(s)
  }
  dispose(){
    this.approach?.dispose()
    this.trees?.clear()
    if(this.harbour)dispose(this.harbour)
    this.sections.forEach(dispose)
    this.sections.clear()
    this.rails.clear()
    dispose(this.landmark)
    this.group.removeFromParent()
  }
}

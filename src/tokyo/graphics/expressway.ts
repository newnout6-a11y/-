import { lap } from '../hakone'
import { Course } from '../course'
import { Batch } from './batch'
import type { Materials } from './batch'
import { Group, BufferGeometry, Mesh, Points } from 'three'
import { gantry,motorway,panorama } from './metropolis'
import type {Caldera} from './terrain'
import {RoadTrees} from './grove'
import { ridge } from './forest'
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
  private last=-10000
  constructor(private course:Course,private mat:Materials,private land?:Caldera){
    const b=new Batch()
    if(land)this.trees=new RoadTrees(this.group,this.mat,land.trees)
    if(course.id==='night')panorama(b,course)
    gantry(b,course,course.spec.length,true)
    this.landmark=b.make(mat)
    this.group.add(this.landmark)
    this.update(0,true)
  }
  private installRails(i:number){
    const old=this.rails.get(i)
    if(old)dispose(old)
    const g=guardTile(this.course,i*100,this.damage).make(this.mat)
    g.name=this.damage?.version(i*100)?'damaged guardrail':'guardrail'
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
    const first=loop?tile-4:Math.max(-3,tile-(showroom?3:2))
    const last=tile+4
    const wanted=new Set<number>()
    for(let i=first;i<=last;i++)wanted.add(loop?lap(i*100)/100:i)
    for(const [index,g] of this.sections){
      if(!wanted.has(index)){
        dispose(g);this.sections.delete(index);this.rails.delete(index)
        for(let j=0;j<4;j++)this.trees?.release(index*100+25*j)
      }
    }
    for(const i of wanted){
      if(this.sections.has(i)) continue
      const b=new Batch(),start=i*100
      const {course}=this
      if(course.id==='pass')ridge(b,course,start,this.land!,this.trees!)
      else motorway(b,course,start)
      const g=b.make(this.mat)
      this.group.add(g)
      this.sections.set(i,g)
      this.installRails(i)
    }
    this.trees?.refresh(s)
  }
  dispose(){
    this.trees?.clear()
    this.sections.forEach(dispose)
    this.sections.clear()
    this.rails.clear()
    dispose(this.landmark)
    this.group.removeFromParent()
  }
}

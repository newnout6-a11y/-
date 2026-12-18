import {Group,Mesh} from 'three'
import {looseRail,railTypes} from './guardrails'
import type {Drive} from '../drive'
import {along} from '../tour'
import {roadClosure,timber,type Prop} from '../physics/objects'
import {Batch,type Materials,type Point} from './batch'

function reflector(){
  const b=new Batch()
  b.box([0,.024,0],.30,.048,.30,0x242529)
  b.tube([0,.047,0],[0,.96,0],.073,0xe3dfce,8,14,.061)
  b.tube([0,.574,0],[0,.895,0],.069,0x23242a,8)
  for(const h of [.32,.411])b.tube([0,h,0],[0,h+.054,0],.075,0xff6537,8,57)
  b.box([0,.747,0],.09,.116,.149,0xffcb69,0,57)
  return b
}

function cone(){
  const b=new Batch()
  b.box([0,.0215,0],.37,.043,.37,0x222321)
  const ring=(angle:number,h:number):Point=>{
    const r=.155-.187*h
    return [r*Math.cos(angle),h,r*Math.sin(angle)]
  }
  const bands=[.032,.243,.334,.422,.508,.651]
  for(let k=0;k<12;k++){
    const a=k*Math.PI/6,z=(k+1)*Math.PI/6
    for(let j=1;j<bands.length;j++){
      const h=bands[j-1],u=bands[j]
      b.face(ring(z,h),ring(a,h),ring(a,u),ring(z,u),j%2?0xfa5822:0xfaf5dd,57)
    }
  }
  return b
}

// Both finite approaches end at a striped concrete roadblock.
function roadblock(half:number){
  const b=new Batch()
  b.box([0,.49,0],2*half,1,.64,0xa5a5a1,0,8)
  for(let x=-half+.12;x<half-.85;x+=1.25){
    b.box([x+.35,.93,0],.18,.12,.659,0xffbb36,0,57)
    b.face([x,.14,-.324],[x+.55,.14,-.324],[x+.87,.79,-.324],[x+.32,.79,-.324],0xf33a12,57)
  }
  return b
}

// Lightweight chevron painted on a wooden panel. Keep the same paint on
// the exposed outer faces after Physika's polygonal pieces separate.
const yellow=0xffbd38,black=0x2b2a26,wood=0x906136
function arrows(side:number,depth:number){
  const result:Point[][]=[]
  for(const k of [-1,0,1])for(const j of [-1,1]){
    const point=(u:number,v:number):Point=>[(k*.31+u)*side,v*j,depth*side]
    result.push([point(-.14,.265),point(.018,.265),point(.15,0),point(-.008,0)])
  }
  return result
}

function board(){
  const b=new Batch()
  const [w,h,d]=timber.size
  b.box([0,0,0],w,h,d,wood)
  for(const side of [-1,1]){
    b.box([0,0,(d*.5+.002)*side],w-.024,h-.024,.004,yellow,0,57)
    for(const [a,v,c,q] of arrows(side,d*.5+.006))b.face(a,v,c,q,black)
  }
  return b
}

// Clip the black paint onto each exterior triangle once at load time.
function paint(b:Batch,triangle:Point[],side:number){
  for(let poly of arrows(side,timber.size[2]*.5+.002)){
    for(let k=0;k<3&&poly.length;k++){
      const [x,y]=triangle[k],[u,v]=triangle[(k+1)%3]
      const cross=([a,h]:Point)=>(u-x)*(h-y)-(v-y)*(a-x)
      const sense=Math.sign(cross(triangle[(k+2)%3]))
      const out:Point[]=[]
      for(let j=0;j<poly.length;j++){
        const from=poly[j],to=poly[(j+1)%poly.length]
        const a=cross(from)*sense,h=cross(to)*sense
        if(a>=0)out.push(from)
        if((a<0)!==(h<0)){
          const t=a/(a-h)
          out.push([from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t,from[2]])
        }
      }
      poly=out
    }
    for(let i=2;i<poly.length;i++)b.face(poly[0],poly[i-1],poly[i],poly[i],black)
  }
}

function piece(id:number){
  const b=new Batch()
  const part=timber.pieces[id]
  const vertices=part.vertices.map(v=>v.map((n,j)=>n+part.position[j]) as Point)
  for(const [i,j,k] of part.faces){
    const a=vertices[i],v=vertices[j],c=vertices[k]
    const side=Math.sign(a[2])
    const surface=[a,v,c].every(p=>p[2]*side>timber.size[2]*.5-.001)
    b.face(a,v,c,c,surface?yellow:wood,surface?57:14)
    if(surface)paint(b,[a,v,c],side)
  }
  return b
}

/** Clone only transforms, keep meshes shared for the lifetime of the scene. */
export class RoadObjects {
  private readonly models:Group[][]
  private readonly group=new Group()
  private closure?:Group
  private readonly slots=new Uint16Array(3+timber.pieces.length+railTypes.length)
  constructor(private materials:Materials,scene:Group){
    this.models=[cone(),board(),...timber.pieces.map((_,i)=>piece(i)),...railTypes.map(looseRail),reflector()].map(b=>[b.make(materials,true)])
    for(const [base] of this.models)this.group.add(base)
    scene.add(this.group)
  }
  private place(item:Prop,key:number){
    const pool=this.models[key],slot=this.slots[key]++
    if(!pool[slot]){
      pool[slot]=pool[0].clone()
      this.group.add(pool[slot])
    }
    const obj=pool[slot]
    obj.name=item.kind
    obj.visible=true
    obj.position.copy(item.position)
    obj.quaternion.copy(item.rotation)
  }
  update(d?:Drive){
    this.group.visible=!!d
    if(!d)return
    for(const o of this.group.children)o.visible=false
    if(d.course.id!=='pass'&&d.distance-roadClosure<252){
      if(!this.closure){
        const p=d.course.at(roadClosure)
        this.closure=roadblock(d.course.spec.half).make(this.materials,true)
        this.closure.position.set(p.x,p.y,p.z)
        this.group.add(this.closure)
      }
      this.closure.visible=true
    }
    this.slots.fill(0)
    for(const item of d.contacts.props){
      const ds=d.course.id==='pass'?along(item.s,d.distance):item.s-d.distance
      if(Math.abs(ds)>270)continue
      if(item.kind==='post')this.place(item,this.models.length-1)
      else if(item.rail)this.place(item,2+timber.pieces.length+railTypes.indexOf(item.rail))
      else if(item.parts)for(const i of item.parts)this.place(item,i+2)
      else this.place(item,item.kind==='cone'?0:1)
    }
  }
  dispose(){
    for(const [base] of this.models)base.traverse(obj=>{if(obj instanceof Mesh)obj.geometry.dispose()})
    this.closure?.traverse(obj=>{if(obj instanceof Mesh)obj.geometry.dispose()})
    this.group.removeFromParent()
  }
}

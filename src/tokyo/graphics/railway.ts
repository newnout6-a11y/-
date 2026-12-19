import {Group, Mesh, Points} from 'three'
import {type Course} from '../course'
import {Batch,point,type Point,type Materials} from './batch'

const silver=0xa6afba,metal=0x555f6a,black=0x181f28,rust=0xa83923,light=0xe7e1d5
const step=18.33,cars=6
export function rail(course:Course,s:number){
  const offset=17.24+1.19*Math.sin(s/169)+.61*Math.cos(s/78)
  const p=course.at(s,offset)
  p.y+=-1.153+1.886*Math.sin((s-43)/97)+.446*Math.cos(s/67)
  return p
}

/** Both ends of every section are evaluated from the same function. The
 * continuous slab, rail heads, return guard, conduits and catenary use the
 * vehicle spline even where the motorway changes grade. */
export function viaduct(b:Batch,course:Course,start:number){
  for(let s=start;s<start+100;s+=5){
    const a=rail(course,s),z=rail(course,s+5)
    const at=(p:typeof a,x:number,y:number):Point=>[p.x+Math.cos(p.heading)*x,p.y+y,p.z+Math.sin(p.heading)*x]
    const strip=(x:number,y:number,u:number,h:number,col:number,tag=14)=>
      b.face(at(a,x,y),at(z,x,y),at(z,u,h),at(a,u,h),col,tag,1,Math.abs(h-y)*.32)
    const bar=(x:number,y:number,w:number,col:number)=>b.bar(at(a,x,y),at(z,x,y),w,col)
    strip(-2.51,-.23,2.51,-.23,0x737677)
    strip(-2.28,-1.9,2.28,-1.9,0x525864)
    for(const side of [-1,1]){
      strip(2.51*side,-.27,2.27*side,-1.91,0x969a9d,8)
      strip(2.51*side,-.29,2.51*side,.56,0xa3a7ae,8)
      bar(.57*side,-.163,.268,black)
      bar(.57*side,-.035,.096,metal)
      bar(2.51*side,.53,.095,silver)
      bar(2.51*side,1.02,.065,metal)
      bar(2.51*side,.81,.057,metal)
      bar(2.49*side,-.419,.081,black)
      b.bar(at(a,2.51*side,.51),at(a,2.51*side,1.04),.062,silver)
    }
    if(s%30===0){
      b.box(point(a,-13.5),2.16,23.89,2.06,0x8a929b,a.heading,8)
      b.box(point(a,-2.02),4.56,.69,2.65,silver,a.heading,8)
      b.bar(at(a,2.24,-.59),at(a,2.24,5.89),.136,metal)
      b.bar(at(a,2.24,5.66),at(a,-.47,5.66),.123,metal)
      b.bar(at(a,2.24,4.04),at(a,.37,5.66),.08,metal)
      b.tube(at(a,0,5.69),at(a,0,5.06),.106,silver,6)
    }
    bar(0,5.083,.048,black)
    bar(0,5.427,.034,metal)
  }
}

function coach(type:'cab'|'middle'|'power'|'tail',m:Materials){
  const b=new Batch()
  const end=type==='cab'||type==='tail'
  const a=-9,z=9
  // Extruded rounded shoulders, sealed bellows, a brushed aluminium sill,
  // recessed plug doors and a contrasting belt below the windows.
  for(const side of [-1,1]){
    const profile=[[0,.684],[1.27,.684],[1.434,.896],[1.451,2.96],[1.389,3.41],[1.27,3.53],[.86,3.634],[0,3.69]]
    for(let j=1;j<profile.length;j++){
      const [x,y]=profile[j-1],[u,v]=profile[j]
      const p:Point=[x*side,y,a],q:Point=[u*side,v,a]
      const r:Point=[x*side,y,z],s:Point=[u*side,v,z]
      b.face(p,q,s,r,j<3?metal:silver,10,3.34,.48)
      b.face(p,q,[0,v,a],[0,y,a],silver)
      b.face(r,s,[0,v,z],[0,y,z],metal)
    }
    const rect=(s:number,y:number,w:number,h:number,depth:number,col:number,tag=14,level=1)=>{
      const x=depth*side
      b.face([x,y,s],[x,y,s+w],[x,y+h,s+w],[x,y+h,s],col,tag,1,1,level)
    }
    rect(a+.03,1.251,17.94,.323,1.468,rust)
    rect(a+.03,1.581,17.94,.066,1.471,0xe7a456)
    rect(a+.03,3.023,17.94,.091,1.45,0x924431)
    for(let j=0;j<4;j++){
      const u=-8.55+j*4.47
      rect(u,.836,1.357,2.246,1.477,black)
      for(let k=0;k<2;k++){
        const v=u+.033+k*.665
        rect(v,.858,.619,2.197,1.484,silver)
        rect(v+.069,1.714,.495,1.02,1.493,black)
        rect(v+.1,1.749,.423,.946,1.497,0xced0cb,48,.713)
      }
      const lightColor=(j+(type==='middle'?0:1))%3===1?0xe7d3ab:0xc3d1d5
      rect(u+1.602,1.746,2.468,1.192,1.476,black)
      for(let k=0;k<2;k++){
        const v=u+1.672+k*1.198
        rect(v,1.811,1.131,1.047,1.485,lightColor,48,.786)
        rect(v,2.74,1.131,.093,1.488,light,48,1.19)
        rect(v,2.052,1.131,.066,1.488,0x718084)
        if((j+k)%3===0||type==='power'){
          rect(v+.131,1.807,.486,.289,1.492,black)
          rect(v+.251,2.041,.219,.24,1.496,0x2b3036)
        }
      }
    }
    for(const k of [-1,1]){
      for(const off of [-.86,.86]){
        const v=6.67*k+off
        b.tube([.86*side,.357,v],[1.21*side,.357,v],.357,black,10)
      }
      b.box([1.108*side,.53,6.67*k],.315,.362,2.67,metal)
    }
  }
  b.box([0,.386,0],2.12,.51,8.46,black)
  b.box([0,3.781,-2.17],2.146,.413,6.26,metal,0,11)
  b.box([0,3.975,-2.17],2.157,.065,6.261,silver)
  if(type==='power'){
    for(const side of [-1,1]){
      b.bar([.58*side,3.68,3.87],[.58*side,4.418,5.06],.078,black)
      b.bar([.58*side,4.418,5.06],[.58*side,5.035,3.948],.07,metal)
    }
    b.bar([-1.12,5.035,3.948],[1.12,5.035,3.948],.068,black)
  }
  if(end){
    const rear=type==='tail',dir=rear?1:-1
    b.box([0,2.315,dir*9.02],2.627,1.671,.082,black)
    b.box([0,2.393,dir*9.07],2.493,.914,.065,0x273a49)
    b.box([0,3.01,dir*9.085],.972,.167,.04,0xf59645,0,48)
    b.box([0,1.347,dir*9.051],2.69,.31,.033,rust)
    for(const side of [-1,1]){
      b.box([.516*side,2.335,dir*9.15],.046,1.39,.088,metal)
      const p:Point=[side*1.014,1.694,dir*9.164]
      b.box(p,.298,.103,.089,rear?0xff351a:0xfff3ce,0,48)
      b.lamp([p[0],p[1],p[2]+dir*.12],rear?0xfe2318:0xffecce,rear?.81:2.87,.923)
    }
  }
  if(type!=='tail')b.box([0,2.025,9.14],2.374,2.77,.394,black)
  return b.make(m,true)
}

/** A curve shortens the inside track and lengthens the outside track.
 * Parameterise by metres of rail to keep the couplers together. */
export class Line{
  private distances:Float64Array
  constructor(readonly track:Course){
    this.distances=new Float64Array(track.extent+961)
    let previous=rail(track,-420)
    for(let i=1;i<this.distances.length;i++){
      const v=rail(track,i-420)
      this.distances[i]=this.distances[i-1]+Math.hypot(v.x-previous.x,v.z-previous.z,v.y-previous.y)
      previous=v
    }
  }
  distance(s:number){
    const i=Math.floor(s)+420
    return this.distances[i]+(s-Math.floor(s))*(this.distances[i+1]-this.distances[i])-this.distances[420]
  }
  at(metres:number){
    const d=metres+this.distances[420]
    let lo=0,hi=this.distances.length-1
    while(hi-lo>1){
      const m=(lo+hi)>>1
      if(this.distances[m]<d)lo=m
      else hi=m
    }
    return rail(this.track,lo-420+(d-this.distances[lo])/(this.distances[hi]-this.distances[lo]))
  }
}
export class Commuter{
  readonly group=new Group()
  private template:Group[]
  private carriages:Group[][]
  private line:Line
  constructor(materials:Materials,track:Course){
    this.line=new Line(track)
    this.template=(['cab','middle','power','tail'] as const).map(t=>coach(t,materials))
    this.carriages=Array.from({length:2},()=>[0,1,2,1,2,3].map(i=>{
      const g=this.template[i].clone()
      this.group.add(g)
      return g
    }))
  }
  update(station:number,t:number){
    const s=this.line.distance(station)
    const speed=19.88,interval=887,lead=154-t*speed
    const k=Math.floor((s-lead)/interval)
    for(let n=0;n<2;n++){
      const front=lead+(k+n)*interval
      for(let j=0;j<cars;j++){
        const coach=this.carriages[n][j]
        const u=front+j*step
        coach.visible=u>s-188&&u<s+375
        if(!coach.visible)continue
        const a=this.line.at(u-8.74),b=this.line.at(u+8.74)
        const dx=b.x-a.x,dz=b.z-a.z
        coach.position.set((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5)
        coach.rotation.set(Math.atan2(a.y-b.y,Math.hypot(dx,dz)),Math.atan2(dx,dz),0,'YXZ')
      }
    }
  }
  dispose(){
    this.group.removeFromParent()
    for(const g of this.template)g.traverse(o=>{if(o instanceof Mesh||o instanceof Points)o.geometry.dispose()})
  }
}

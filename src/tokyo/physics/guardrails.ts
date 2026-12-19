import {smooth,type Course} from '../course'
import {lap} from '../hakone'
import {along,closestSight,rollingBridge,tunnel} from '../tour'
import guard from '../media/world/guard.json' with {type:'json'}
import type {Prop} from './objects'

export const profiles={
  beam:{height:.62,offset:.018,width:.12,depth:.426,mass:guard.mass,strength:1},
  tube:{height:.683,offset:.134,width:.096,depth:.52,mass:19,strength:.72},
  wood:{height:.573,offset:.167,width:.09,depth:.415,mass:24,strength:.64},
  bridge:{height:.72,offset:.20,width:.14,depth:.65,mass:64,strength:1.15},
  city:{height:.97,offset:.35,width:.10,depth:.10,mass:35,strength:1.18}
}
export type Rail=keyof typeof profiles

// The gravel beyond the painted edge is driveable. The retaining fence is
// set back, tapering into steel at either end and around the lookout bay.
export function shoulder(station:number,side:number){
  const s=lap(station)
  let edge=0
  if(s>=6126&&s<=6844){
    edge=Math.min(s-6126,6844-s)
    if(side>0)edge=Math.min(edge,Math.abs(s-6550)-56)
  }else if(side>0&&s>=158&&s<=326)edge=Math.min(s-158,326-s)
  else if(side<0&&s>=1008&&s<=1162)edge=Math.min(s-1008,1162-s)
  return 1.42*smooth(edge/16)
}

// The renderer and contact solver must agree on openings, masonry and
// rail types. The station is the start of a two-metre mountain section.
export function mountainEdge(s:number,side:number){
  if(s>=tunnel[0]-2&&s<tunnel[1]+2)return 'tunnel'
  if(s>=rollingBridge[0]-1&&s<rollingBridge[1])return 'bridge'
  const turn=closestSight(s)
  if(side===turn.side&&Math.abs(along(s,turn.s))<49){
    const gap=turn.id==='cedars'?4.36:turn.id==='lake'?9.26:turn.id==='sky'||turn.id==='fuji'?11.39:0
    return Math.abs(along(s+1,turn.s))<gap||['workshop','tea','pier'].includes(turn.id)?'gap':'tube'
  }
  if(side>0&&s>2730&&s<4416)return 'tube'
  if(s>4950&&s<5734)return side>0?'wood':'stone'
  if(side<0&&(s>1186&&s<1862||s>2210&&s<=2670||s>4388&&s<4910))return 'wall'
  if(shoulder(s,side)>0||shoulder(s+2,side)>0)return 'open'
  return 'beam'
}

export function railAt(course:Course,s:number,side:number):Rail|undefined{
  if(course.id!=='pass')return 'city'
  const kind=mountainEdge(lap(s),side)
  if(kind==='beam'||kind==='tube'||kind==='wood'||kind==='bridge')return kind
}

const {floor,abs,max,min,sqrt,cos,sin}=Math
const key=(s:number,side:number)=>s*2+(side>0?1:0)

/** Permanent deformation belongs to this drive, even when the physics
 * neighbourhood is unloaded or the player calls for recovery. */
export class Guardrails {
  readonly length:number
  private readonly bends=new Map<number,number>()
  private readonly gaps=new Set<number>()
  private readonly tiles=new Map<number,number>()
  revision=0
  constructor(readonly course:Course){this.length=course.id==='pass'?2:5}
  private at(s:number){return this.course.id==='pass'?lap(s):s}
  private start(s:number){return floor(s/this.length)*this.length}
  missing(s:number,side:number){return this.gaps.has(key(this.at(s),side))}
  fold(s:number,side:number){return this.bends.get(key(this.at(s),side))??0}
  version(s:number){return this.tiles.get(floor(this.at(s)/100))??0}
  boundary(s:number,side:number){
    const edge=this.course.edge(s,side)
    if(this.course.id!=='pass')return edge-.077
    return edge+shoulder(s,side)+this.offset(s,side)-.077
  }
  offset(s:number,side:number){
    // Concrete on the expressway stays in place under the steel handrail.
    if(this.course.id!=='pass'||!this.revision)return 0
    const lo=this.start(s),t=(s-lo)/this.length
    return this.fold(lo,side)*(1-t)+this.fold(lo+this.length,side)*t
  }
  strike(station:number,side:number,speed:number,mass:number){
    const s=this.start(station),end=s+this.length
    const kind=railAt(this.course,s,side)
    if(!kind||this.missing(s,side))return
    const spec=profiles[kind],mid=(s+end)*.5
    // Interpolate the first failure of BOTH fixed joints from the
    // Physika specimen. Only kinetic energy normal to the rail counts.
    const u=abs(station-mid)*2/this.length
    const samples=guard.trials
    const i=samples.findIndex(q=>q.offset>=u)
    const a=samples[i>0?i-1:samples.length-1],b=samples[i>0?i:samples.length-1]
    const release=(i===0?samples[0].release:i<0?b.release:
      a.release+(b.release-a.release)*(u-a.offset)/(b.offset-a.offset))*spec.strength
    const impact=speed*sqrt(mass/guard.vehicle)
    if(impact<1.65*spec.strength)return
    const previous=(this.fold(s,side)+this.fold(end,side))*.5
    const broken=impact>=release*max(.6,1-previous)
    const depth=broken?.87:min(.46,previous+.33*(impact/release)**2)
    if(depth<=previous+.012)return
    const fold=kind==='bridge'?min(depth,.48):depth
    if(fold<=previous+.012&&!broken)return
    const before=this.offset(mid,side)
    this.revision++
    for(const node of [s,end]){
      const k=key(this.at(node),side)
      this.bends.set(k,max(this.bends.get(k)??0,fold))
    }
    for(const pos of [s-this.length,s,end])this.tiles.set(floor(this.at(pos)/100),this.revision)
    let loose:Prop|undefined
    if(broken){
      this.gaps.add(key(this.at(s),side))
      const x=(this.course.edge(mid,side)+before+spec.offset)*side
      const p=this.course.at(mid,x),y=-p.heading*.5,r=Math.atan(p.pitch)*.5
      const kick=kind==='city'?min(9,speed*.48):min(5,speed*.19)
      loose={kind:'rail',rail:kind,s:mid,x,hit:true,
        position:{x:p.x,y:p.y+spec.height,z:p.z},
        rotation:{x:cos(y)*sin(r),y:sin(y)*cos(r),z:-sin(y)*sin(r),w:cos(y)*cos(r)},
        motion:{linear:{x:cos(p.heading)*kick*side,y:min(4,kick*.7),z:sin(p.heading)*kick*side},
          angular:{x:0,y:(mid-station)*kick,z:-side*kick}}}
    }
    return {loose,start:s-this.length,end:end+this.length,travel:this.offset(mid,side)-before}
  }
}

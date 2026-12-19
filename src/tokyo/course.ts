import {angle,lap,ribbon,lapLength} from './hakone'
import {baseEdge,roadEdge} from './tour'

/** World distances in metres. A positive heading or offset points right.
 * Sampling by arc length keeps traffic and finish times independent of turns. */
export const courses = {
  night: {length: 2880, lanes: 4, lane: 3.65, half: 8.15, duration: 100},
  pass: {length: 2140, lanes: 2, lane: 4.18, half: baseEdge, duration: 125},
  bay: {length: 3560, lanes: 3, lane: 3.85, half: 6.55, duration: 105},
} as const
export type Route = keyof typeof courses
export const driftGoal=350
export const closePassGoal=5
export const trialLength=850
export type Frame = { x:number, y:number, z:number, heading:number, pitch:number, bend:number }
export const clamp = (x:number, lo:number, hi:number) => Math.max(lo,Math.min(x,hi))
export const damp = (value:number,target:number,speed:number,dt:number) =>
  value + (target-value)*(1-Math.exp(-speed*dt))
export function smooth(t:number) {
  const a = clamp(t,0,1)
  return a*a*(3-2*a)
}
export function random(seed:number) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223) | 0
    return (seed>>>0)/4294967296
  }
}
const {sin,cos} = Math
function direction(route:Route,s:number){
  const k=smooth((s-38)/105)
  if(route==='bay') return k*(.49*sin(s/151)+.19*sin(s/74))
  return k*(.49*sin(s/119)+.16*sin(s/50))
}
function elevation(route:Route,s:number){
  const k=smooth((s-65)/160)
  if(route==='bay') return k*(4.5*sin(s/162)+2*cos(s/83))
  return k*(2.5*sin(s/125)+1.25*cos(s/52))
}
const before=480
export class Course {
  readonly spec
  readonly extent:number
  private readonly nodes:Frame[]=[]
  constructor(readonly id:Route) {
    this.spec=courses[id]
    this.extent=id==='pass'?lapLength:this.spec.length
    if(id==='pass')return
    let x=0,z=before
    for(let s=-before;s<=this.spec.length+600;s+=2){
      const heading=direction(id,s)
      const y=elevation(id,s)
      const pitch=(elevation(id,s+1)-elevation(id,s-1))/2
      const bend=(direction(id,s+1)-direction(id,s-1))/2
      this.nodes.push({x,y,z,heading,pitch,bend})
      x+=2*sin(direction(id,s+1))
      z-=2*cos(direction(id,s+1))
    }
  }
  edge(s:number,side:number){
    return this.id==='pass'?roadEdge(s,side):this.spec.half
  }
  at(s:number, offset=0):Frame{
    if(this.id==='pass'){
      const i=lap(s),j=Math.floor(i),t=i-j
      const a=ribbon[j],b=ribbon[j+1]??ribbon[0]
      const heading=a.heading+angle(b.heading-a.heading)*t
      return {x:a.x+(b.x-a.x)*t+offset*cos(heading),y:a.y+(b.y-a.y)*t,
        z:a.z+(b.z-a.z)*t+offset*sin(heading),heading,
        pitch:a.pitch+(b.pitch-a.pitch)*t,bend:a.bend+(b.bend-a.bend)*t}
    }
    const i=clamp((s+before)*.5,0,this.nodes.length-1.00001)
    const n=Math.floor(i), t=i-n,a=this.nodes[n],b=this.nodes[n+1]
    const heading=a.heading+(b.heading-a.heading)*t
    return {x:a.x+(b.x-a.x)*t+offset*cos(heading),y:a.y+(b.y-a.y)*t,
      z:a.z+(b.z-a.z)*t+offset*sin(heading),heading,
      pitch:a.pitch+(b.pitch-a.pitch)*t,bend:a.bend+(b.bend-a.bend)*t}
  }
  lane(index:number) { return (index-(this.spec.lanes-1)*.5)*this.spec.lane }
}

import {angle} from '../hakone'
import type {Course,Frame} from '../course'

const {sin,cos,abs,hypot,max}=Math
export type Hull=readonly [halfWidth:number,halfLength:number]

/** s and x locate the mesh origin. Velocities are at the centre of mass.
 * The body frame is forward/right, clockwise as seen from above. */
export class Chassis {
  s=0
  x=0
  yaw=0
  forward=0
  right=0
  omega=0
  // Sprung body displacement relative to its equilibrium ride height and
  // vertical velocity in world coordinates (m and m/s).
  heave=0
  vertical=0
  support=1
  contact=0
  collisionSpeed=0
  strikeSide=0
  strikeFront=0
  trafficHit=false
  brokeRail=false
  constructor(readonly hull:Hull,readonly mass:number,readonly inertia:number,readonly cog=0){}
  get speed(){return hypot(this.forward,this.right)}
  get roadLateral(){return sin(this.yaw)*this.forward+cos(this.yaw)*this.right}
  get progress(){return cos(this.yaw)*this.forward-sin(this.yaw)*this.right}
  get extent(){return this.hull[0]*abs(cos(this.yaw))+this.hull[1]*abs(sin(this.yaw))}
  get length(){return this.hull[1]*abs(cos(this.yaw))+this.hull[0]*abs(sin(this.yaw))}
  begin(h:number,road:Frame){
    this.contact=max(0,this.contact-h)
    this.collisionSpeed=0
    this.trafficHit=false
    this.brokeRail=false
    const along=this.progress+sin(this.yaw)*this.omega*this.cog
    const roadSpeed=road.pitch*along/max(.45,1-road.bend*this.x)
    // 1.9 Hz spring with compression/rebound damping. The road cannot
    // pull the wheels down over a crest. Progressive bump stops at 65 mm.
    const speed=this.vertical-roadSpeed
    const bump=max(0,-this.heave-.065)
    const force=-145*this.heave-speed*(speed>0?15.5:12)+bump*950
    this.support=max(0,1+force/9.80665)
    this.vertical+=(this.support-1)*9.80665*h
  }
  // Transport *momentum*, not velocity components locked to the rotating car.
  // The Frenet metric accounts for distance on inside and outside lines.
  advance(course:Course,h:number){
    if(!this.forward&&!this.right&&!this.omega){
      this.heave+=this.vertical*h
      return
    }
    const road=course.at(this.s)
    const turn=this.omega*h
    const u=this.forward,v=this.right
    const mid=this.yaw+turn*.5
    const along=this.progress+sin(mid)*this.omega*this.cog
    const across=this.roadLateral-cos(mid)*this.omega*this.cog
    const curve=road.bend*along/max(.45,1-road.bend*this.x)*h*.5
    const lateral=across-along*curve
    const ds=(along+across*curve)*h/max(.45,1-road.bend*(this.x+lateral*h*.5))
    this.s+=ds
    this.x+=lateral*h
    const next=course.at(this.s)
    this.heave+=this.vertical*h+road.y-next.y
    this.yaw=angle(this.yaw+turn+road.heading-next.heading)
    this.forward=cos(turn)*u+sin(turn)*v
    this.right=cos(turn)*v-sin(turn)*u
  }
}

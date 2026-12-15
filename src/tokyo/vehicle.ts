import {cars,type CarId} from './cars'
import {clamp,damp,smooth,type Course} from './course'
import {angle} from './hakone'
import type {Controls} from './drive'

export interface Pose {
  spin:number; steer:number; roll:number; pitch:number; brake:number; signal:number; reversing:boolean
}
export const still:Pose={spin:0,steer:0,roll:0,pitch:0,brake:0,signal:0,reversing:false}

// Handling values for this game. In particular the tyre coefficients describe
// the virtual road. They are not measured performance claims about real cars.
type Tune={
  mass:number;wheelbase:number;front:number;cg:number;awd:number;grip:number;
  kilowatts:number;shift:number;rotationalRadius:number;response:number
}
export const handling:Record<CarId,Tune>={
  r34:    {mass:1560,wheelbase:2.667,front:.56,cg:.495,awd:.38,grip:1.17,kilowatts:242,shift:.166,rotationalRadius:1.306,response:4.8},
  supra:  {mass:1495,wheelbase:2.54,front:.535,cg:.49,awd:0,grip:1.134,kilowatts:235,shift:.193,rotationalRadius:1.272,response:4.6},
  bmw:    {mass:1440,wheelbase:2.688,front:.501,cg:.51,awd:0,grip:1.107,kilowatts:211,shift:.193,rotationalRadius:1.29,response:5.4},
  lada:   {mass:1070,wheelbase:2.412,front:.548,cg:.574,awd:0,grip:.968,kilowatts:118,shift:.236,rotationalRadius:1.143,response:3.6},
  mustang:{mass:1740,wheelbase:2.718,front:.536,cg:.517,awd:0,grip:1.119,kilowatts:348,shift:.149,rotationalRadius:1.415,response:5.7},
  italia: {mass:1485,wheelbase:2.651,front:.427,cg:.449,awd:0,grip:1.242,kilowatts:385,shift:.105,rotationalRadius:1.223,response:6.7}
}
const {max,min,abs,sign,cos,sin,atan2,hypot}=Math
const g=9.80665
const ratios=[.235,.392,.55,.716,.875,1.035]
const signedAngle=(heading:number)=>{
  const dir=cos(heading)<0?-1:1
  return atan2(sin(heading)*dir,cos(heading)*dir)
}
export function bodyReach(car:CarId,yaw:number){
  const [w,h]=cars[car].hull
  return w*abs(cos(yaw))+h*abs(sin(yaw))
}
export function bodyLength(car:CarId,yaw:number){
  const [w,h]=cars[car].hull
  return h*abs(cos(yaw))+w*abs(sin(yaw))
}

/**
 * Four tyre contact patches in an SAE-style local frame (+forward, +right).
 * A road coordinate is used only for collision queries and sampling the grade.
 * We integrate momentum and yaw, then project velocity onto the road frame.
 * Steering aid adds a bounded road-wheel angle, never a position correction.
 */
export class VehicleDynamics {
  readonly tune:Tune
  readonly stats
  s=0
  x=0
  yaw=0
  forward=0
  right=0
  omega=0
  steer=0
  steering=0
  throttle=0
  brake=0
  load=0
  gear=1
  rpm=850
  spin=0
  slide=0
  travel=0
  longitudinal=0
  lateral=0
  roadLateral=0
  roll=0
  pitch=0
  wheelspin=0
  contact=0
  collisionSpeed=0
  cruise=0
  distanceOnRoad=0
  assisted=true
  private shift=0
  private reverseAllowed=true
  private reversing=false
  private reverseHold=0
  private correction=0
  private clutch=0
  private pedalDown=false
  private releaseToCancel=false
  constructor(readonly course:Course,readonly car:CarId){
    this.stats=cars[car]
    this.tune=handling[car]
  }
  get speed(){return hypot(this.forward,this.right)}
  get travelYaw(){return angle(this.yaw+atan2(this.right,max(abs(this.forward),.5))*sign(this.forward))}
  toggleCruise(){
    if(this.cruise>0||this.forward<3||this.contact>0||this.brake>.05)this.cruise=0
    else this.cruise=clamp(Math.round(this.forward*3.6),11,150)/3.6
    this.releaseToCancel=this.cruise>0&&this.pedalDown
  }
  changeCruise(step:-1|1){
    if(!this.cruise)return
    const kmh=Math.round(this.cruise*3.6)
    const round=step===1?Math.floor:Math.ceil
    this.cruise=clamp((round(kmh/5)+step)*5,11,150)/3.6
  }
  set(s:number,x:number,yaw=0){
    this.s=s;this.x=x;this.yaw=angle(yaw)
    this.forward=this.right=this.omega=this.cruise=this.spin=this.distanceOnRoad=this.travel=0
    this.roadLateral=this.throttle=this.brake=this.load=this.slide=this.wheelspin=0
    this.steer=this.steering=this.longitudinal=this.lateral=this.pitch=this.roll=0
    this.contact=this.collisionSpeed=this.shift=this.clutch=this.correction=0
    this.rpm=850;this.gear=1
    this.reversing=false;this.reverseAllowed=true;this.reverseHold=0
    this.releaseToCancel=this.pedalDown=false
  }
  private pedals(input:Controls,h:number,slope:number){
    let gas=clamp(input.gas,0,1),brake=clamp(input.brake,0,1)
    // Accept F while W is still down. A subsequent pedal press always
    // cancels cruise. Brake and handbrake act immediately, even during setup.
    this.pedalDown=gas>.04
    if(!this.pedalDown)this.releaseToCancel=false
    if(brake>.02||input.handbrake||this.pedalDown&&!this.releaseToCancel||this.forward<2.5)this.cruise=0
    const v=this.forward
    // Stopping at a lookout must not spontaneously put the car in reverse.
    // Release the brake once at rest, then press and hold to back up.
    if(v>.4||gas>.035)this.reverseAllowed=false
    if(brake<.035&&abs(v)<.035&&!gas)this.reverseAllowed=true
    if(v>=-.18&&gas>.035)this.reversing=false
    if(this.reverseAllowed&&brake>.12&&abs(v)<.45&&!gas&&!input.handbrake){
      this.reverseHold+=h
      if(this.reverseHold>.21)this.reversing=true
    }else this.reverseHold=0
    if(this.reversing){
      const b=brake
      brake=gas;gas=b*.64
    }
    const speed=abs(v)
    const cap=this.stats.speed/3.6
    const m=this.tune.mass
    const drag=.135+.011*speed+speed*speed*this.tune.kilowatts*895/(m*cap**3)
    if(this.cruise>0){
      const error=this.cruise-v
      const target=error*1.69+drag+g*slope+.37
      gas=clamp(target/6.7,0,.84)
      brake=clamp(-target/8,0,.34)
    }
    const request=brake>.035?0:gas
    this.throttle=damp(this.throttle,request,request>this.throttle?this.tune.response:13,h)
    this.brake=damp(this.brake,brake,brake>this.brake?10.6:16,h)
    this.shift=max(0,this.shift-h)
    if(this.reversing)this.gear=-1
    else if(this.gear<1)this.gear=1
    const ratio=speed/cap
    const threshold=.61+.39*smooth(this.throttle*1.15)
    if(!this.shift&&this.gear>0){
      if(this.gear<6&&ratio>threshold*ratios[this.gear-1]){
        this.gear++;this.shift=this.tune.shift
      }else if(this.gear>1&&ratio<threshold*ratios[this.gear-2]*.731){
        this.gear--;this.shift=this.tune.shift*.64
      }
    }
    const gearTop=this.reversing?12.8:cap*ratios[this.gear-1]
    const norm=clamp(speed/gearTop,0,1.16)
    const idle=825+36*cos(this.travel*.71)
    const free=idle+this.throttle*(1500+this.wheelspin*2450)
    const shaft=min(this.stats.rpm,max(free,norm*this.stats.rpm)+this.wheelspin*1170)
    this.rpm=damp(this.rpm,shaft,10.2,h)
    this.clutch=damp(this.clutch,this.shift>0?.14:1,24,h)
    const power=this.tune.kilowatts*913*(.862+.138*sin(min(1,norm)*Math.PI))
    const drive=min(this.reversing?4.3:this.stats.power*.759,power/(m*max(7,speed)))
    // Releasing the pedal cuts drive torque immediately. The throttle body
    // and engine revs still decay smoothly when the driveline unloads.
    this.load=min(request,this.throttle)*this.clutch*(1-smooth((norm-1.01)/.085))
    const coast=(.34+.68*norm)*smooth(speed/1.3)*(1.-this.throttle)
    return {drive:drive*m*this.load*(this.reversing?-1:1),resistance:(drag+coast)*Math.tanh(v*3)}
  }

  private rack(input:Controls,bend:number,h:number){
    const v=abs(this.forward)
    const command=clamp(input.steer,-1,1)
    this.steering=damp(this.steering,command,abs(command)<.02||command*this.steering<0?13.2:6.3,h)
    const range=.546/(1+v*v*(this.assisted&&!input.handbrake?.0116:.0089))+.009
    const err=signedAngle(this.yaw)
    const direction=cos(this.yaw)<0?-1:1
    const assist=this.assisted&&!input.handbrake&&this.forward>0?
      smooth((v-2.2)/6.9)*(1-smooth((abs(err)-.41)/.49)):0
    const road=clamp(bend*direction*this.tune.wheelbase,-.142,.142)
    // Light self-aligning action at the wheel. Leave deliberate steering
    // and slides alone, so an unsteered car still runs wide.
    const centre=smooth(1-abs(this.steering))
    const restoring=(-err*this.tune.wheelbase*3.13/max(5,v)-
      (this.omega-bend*direction*v)*.016)*(.34+.66*centre)
    this.correction=damp(this.correction,assist*clamp(road*.74+restoring,-range*.8,range*.8),11.2,h)
    const lock=this.steering*range+this.correction
    this.steer=damp(this.steer,clamp(lock,-.588,.588),23,h)
  }

  tick(input:Controls,h:number){
    const road=this.course.at(this.s)
    const slope=road.pitch*cos(this.yaw)
    this.collisionSpeed=0
    this.contact=max(0,this.contact-h)
    this.rack(input,road.bend,h)
    const {mass:m,wheelbase:wb,front,cg,awd,grip,rotationalRadius}=this.tune
    const {drive,resistance}=this.pedals(input,h,slope)
    const track=this.stats.axle[0]*2
    const frontLoad=clamp(front-this.longitudinal*cg/(g*wb),.24,.78)
    const leftLoad=clamp(.5+this.lateral*cg/(g*track),.16,.84)
    const moving=abs(this.forward)
    let force=0,sideways=0,torque=0,breakaway=0
    const hf=input.handbrake?1:0
    for(let axle=0;axle<2;axle++){
      const a=axle===0
      const z=wb*(a?1-front:-front)
      const normal=m*g*(a?frontLoad:1-frontLoad)
      const requested=.5*drive*(a?awd:1-awd)
      const brakes=.5*m*(this.brake*11.9*(a?.663:.337)+(a?0:hf*8.5))
      const mu=grip*(a?1:1.035-.674*hf)
      // Reduce axle torque as the inside wheel unloads in a bend. The same
      // cap on both wheels prevents a burst of yaw when tapping the throttle.
      // Handbrake turns and unassisted driving keep full control of slip.
      const reserve=smooth((abs(this.lateral)-1.4)/7)
      const available=normal*mu*min(leftLoad,1-leftLoad)*(1-.47*reserve)
      const driveForce=this.assisted&&!hf?clamp(requested,-available,available):requested
      for(let j=-1;j<=1;j+=2){
        const x=j*track*.5
        const lock=a?atan2(wb*sin(this.steer),wb*cos(this.steer)-x*sin(this.steer)):0
        const c=cos(lock),s=sin(lock)
        const normalLoad=normal*(j<0?leftLoad:1-leftLoad)
        const limit=normalLoad*mu
        const u=this.forward-this.omega*x, v=this.right+this.omega*z
        const fwd=c*u+s*v,side=c*v-s*u
        const forceRequest=driveForce-brakes*clamp(fwd/.42,-1,1)
        const longitudinal=clamp(forceRequest,-limit,limit)
        const slip=atan2(side,max(4.5,abs(fwd)))
        // Combined slip: a locked rear axle has little lateral force to
        // spare. The progressive drop past peak avoids a binary grip switch.
        const excess=smooth((abs(slip)-.105)/.39)
        const fraction=longitudinal/limit
        const lateralLimit=limit*Math.sqrt(max(.018,1-.951*fraction*fraction))*
          (1.-excess*(a?.098:.14*this.stats.drift))
        const transverse=-lateralLimit*Math.tanh(slip*(a?12.1:14.2)/mu)
        const F=c*longitudinal-s*transverse,R=s*longitudinal+c*transverse
        force+=F;sideways+=R;torque+=z*R-x*F
        if(!a)breakaway=max(breakaway,abs(driveForce)/limit-1)
      }
    }
    this.wheelspin=damp(this.wheelspin,clamp(breakaway,0,1),6.7,h)
    const acc=force/m-resistance-g*slope, lat=sideways/m-g*road.pitch*sin(-this.yaw)
    let yawAccel=torque/(m*rotationalRadius**2)
    const beta=atan2(this.right,max(4.5,moving))
    if(this.assisted&&this.forward>4){
      const rear=clamp(-beta*3.8,-1.45,1.45)
      const desired=clamp(this.forward*Math.tan(this.steer)/wb,-1.28,1.28)
      const catchSlide=smooth((abs(beta)-.072)/.301)
      const damping=(input.handbrake?.53:1.29+catchSlide*2.74)
      yawAccel+=clamp((desired-this.omega-rear*.54)*damping,-5,5)
    }
    const old=this.forward
    this.forward+=(acc+this.omega*this.right)*h
    this.right+=(lat-this.omega*old)*h
    this.omega=clamp(this.omega+yawAccel*h,-2.92,2.92)
    // Hill hold releases only when the wheels can pull in the intended
    // direction. The first few frames of clutch take-up used to roll back
    // on the steepest ascent even with a positive trigger input.
    const holding=abs(old)<.081&&(this.reversing?acc>=0:acc<=0)
    if((this.load<.012||holding)&&abs(this.forward)<.081&&abs(this.right)<.13){
      this.forward=0
      this.right=0
      this.omega=0
    }
    if(this.brake>.24&&old*this.forward<0)this.forward=0
    this.longitudinal=damp(this.longitudinal,acc,14,h)
    this.lateral=damp(this.lateral,lat,14,h)
    const cs=cos(this.yaw),sn=sin(this.yaw)
    const ds=(cs*this.forward-sn*this.right)*h/max(.6,1-road.bend*this.x)
    this.roadLateral=sn*this.forward+cs*this.right
    this.x+=this.roadLateral*h
    this.s+=ds
    this.yaw=angle(this.yaw+this.omega*h-road.bend*ds)
    this.distanceOnRoad+=abs(ds)
    this.collide(h)
    this.travel+=this.speed*h
    this.spin+=(this.forward+this.wheelspin*4)*h
    this.slide=damp(this.slide,-beta*smooth((moving-2)/7),12.6,h)
    this.roll=damp(this.roll,clamp(this.lateral*.0039,-.061,.061),8.8,h)
    this.pitch=damp(this.pitch,clamp(this.longitudinal*.0037,-.046,.032),9.3,h)
  }
  private collide(h:number){
    const side=sign(this.x)||1
    const length=bodyLength(this.car,this.yaw)
    const edge=min(this.course.edge(this.s,side),this.course.edge(this.s-length,side),
      this.course.edge(this.s+length,side))-bodyReach(this.car,this.yaw)-.082
    if(abs(this.x)<=edge)return
    this.x=side*edge
    const cs=cos(this.yaw),sn=sin(this.yaw)
    const out=max(0,(sn*this.forward+cs*this.right)*side)
    if(!this.contact)this.collisionSpeed=out
    this.contact=.19
    const along=cs*this.forward-sn*this.right
    const drag=max(.43,1-.024*out-1.1*h)
    const bounce=-side*min(3.6,out*.218)
    this.forward=cs*along*drag+sn*bounce
    this.right=-sn*along*drag+cs*bounce
    this.omega=clamp(this.omega*.37-signedAngle(this.yaw)*3.4,-1.76,1.76)
    this.cruise=0
  }
}

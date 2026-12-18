import {cars,type CarId} from './cars'
import {clamp,damp,smooth,type Course} from './course'
import {Chassis} from './physics/chassis'
import {Wheel,differential,patch,rollingSlip} from './physics/tyres'
import {angle} from './hakone'
import type {Controls} from './drive'

export interface Pose {
  wheels?:readonly Wheel[]; heave?:number; spin:number; steer:number; roll:number; pitch:number; brake:number; signal:number; reversing:boolean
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
const {max,min,abs,sign,cos,sin,atan2}=Math
const g=9.80665
const ratios=[.235,.392,.55,.716,.875,1.035]
// Effective rolling radii from the four hub pivots in each car asset.
const radius:Record<CarId,number>={supra:.332,r34:.327,bmw:.322,lada:.311,mustang:.353,italia:.358}

export class VehicleDynamics extends Chassis {
  readonly tune:Tune
  readonly stats
  readonly wheels=[new Wheel(),new Wheel(),new Wheel(),new Wheel()]
  readonly radius:number
  private rollRate=0
  private pitchRate=0
  scrub=0
  steer=0
  steering=0
  steeringLock=.612
  throttle=0
  brake=0
  load=0
  gear=1
  rpm=850
  spin=0
  slide=0
  private travel=0
  longitudinal=0
  lateral=0
  roll=0
  pitch=0
  cruise=0
  assisted=true
  private shift=0
  private reverseAllowed=true
  private reversing=false
  private reverseHold=0
  private clutch=0
  private pedalDown=false
  private releaseToCancel=false
  constructor(readonly course:Course,readonly car:CarId){
    const spec=cars[car],t=handling[car]
    super(spec.hull,t.mass,t.mass*t.rotationalRadius**2,t.front*t.wheelbase-spec.axle[1])
    this.stats=spec
    this.tune=t
    this.radius=radius[car]
  }
  private wheelMass(front:boolean){
    return 1.22/this.radius**2+(front&&!this.tune.awd?0:8)
  }
  get kineticEnergy(){
    let energy=this.mass*this.speed**2+this.inertia*this.omega**2
    for(let i=0;i<4;i++)energy+=this.wheelMass(i<2)*this.wheels[i].speed**2
    return energy*.5
  }
  get travelYaw(){
    // Follow the path during drift, but keep the camera behind the boot in reverse.
    const motion=atan2(this.right,max(abs(this.forward),1.8))
    return angle(this.yaw+motion*(this.gear<0?-1:1)*smooth(this.speed/4))
  }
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
    this.forward=this.right=this.omega=this.cruise=this.spin=this.travel=0
    this.throttle=this.brake=this.load=this.slide=0
    this.steeringLock=.612
    this.steer=this.steering=this.longitudinal=this.lateral=this.pitch=this.roll=0
    this.contact=this.collisionSpeed=this.shift=this.clutch=this.rollRate=this.pitchRate=0
    this.trafficHit=false;this.scrub=0
    this.heave=this.vertical=0;this.support=1
    for(const wheel of this.wheels)wheel.reset(0)
    this.rpm=850;this.gear=1
    this.reversing=false;this.reverseAllowed=true;this.reverseHold=0
    this.releaseToCancel=this.pedalDown=false
  }
  private pedals(input:Controls,h:number,slope:number,boost:number){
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
    const m=this.mass
    const cap=this.stats.speed/3.6
    const drag=.135+.004*speed+speed**2*this.tune.kilowatts*850/(m*cap**3)
    if(this.cruise>0){
      const target=(this.cruise-v)*2+drag+g*slope+.7
      gas=clamp(target/6.4,0,.83)
      brake=clamp(-target/8,0,.4)
    }
    const request=brake>.035?0:gas
    this.throttle=damp(this.throttle,request,request>this.throttle?this.tune.response*1.46:18,h)
    this.brake=damp(this.brake,brake,brake>this.brake?13:18,h)
    this.shift=max(0,this.shift-h)
    const [fl,fr,rl,rr]=this.wheels
    const split=this.tune.awd
    const shaft=abs((fl.speed+fr.speed)*.5*split+(rl.speed+rr.speed)*.5*(1-split))
    const ratio=speed/cap
    const threshold=.59+.38*smooth(this.throttle*1.15)
    if(this.reversing)this.gear=-1
    else if(this.gear<1)this.gear=1
    if(!this.shift&&this.gear>0&&!input.handbrake){
      // Downshift for kickdown. Don't hunt between gears on wheelspin.
      if(this.gear<6&&ratio>threshold*ratios[this.gear-1]){
        this.gear++;this.shift=this.tune.shift
      }else if(this.gear>1&&ratio<threshold*ratios[this.gear-2]*.73&&abs(this.slide)<.12){
        this.gear--;this.shift=this.tune.shift*.64
      }
    }
    const top=this.reversing?12.8:cap*ratios[this.gear-1]
    const revs=shaft/top
    const idle=825+23*cos(this.travel*.71)
    const free=idle+this.throttle*(input.handbrake?3800:1750)
    this.rpm=damp(this.rpm,min(this.stats.rpm,max(free,revs*this.stats.rpm)),16,h)
    this.clutch=damp(this.clutch,this.shift>0?.08:1,27,h)
    const power=this.tune.kilowatts*910*(1+boost*.52)
    const drive=min(this.reversing?4.3:this.stats.power*.9*(1+boost*.29),
      power/(m*max(top*.79,shaft)))*(.87+.13*sin(min(revs,1)*Math.PI))
    const governor=1-smooth((revs-.986)/.069)
    this.load=min(request,this.throttle)*this.clutch*governor
    const coast=(.38+1.06*min(1,speed/top))*(1-min(1,request*2))*smooth(speed/1.6)
    return {drive:input.handbrake?0:drive*m*this.load*(this.reversing?-1:1),
      resistance:(drag+coast)*Math.tanh(v*3)}
  }

  private rack(input:Controls,h:number){
    const v=abs(this.forward),cmd=clamp(input.steer,-1,1)
    const returning=abs(cmd)<.02||cmd*this.steering<0
    this.steering=damp(this.steering,cmd,returning?26:14-3.5*smooth((v-26)/21),h)
    const f=this.tune.wheelbase*(1-this.tune.front)
    const align=atan2(this.right+this.omega*f,max(v,4.5))
    const range=.601/(1+.0082*v*v)+.011
    const sideways=smooth((abs(this.slide)-.051)/.22)*smooth((this.forward-3)/5)
    const highSpeed=smooth((v-23)/19)
    // Self-alignment and the extra lock needed to catch the tail act
    // through the front tyres, never through a torque on the body.
    const counter=this.steering*align>0
    this.steeringLock=range+(.59-range)*sideways*(this.assisted?(counter?.36:.16)*(1-.86*highSpeed):1)
    // Positive caster lets a sliding front axle follow its velocity.
    // With power on, leave enough slip angle for the front tyres to
    // support their share of lateral force. A lift lets them unwind.
    const power=smooth((this.throttle-.29)/.61)*smooth((abs(this.slide)-.088)/.095)*
      (1-smooth((v-23)/6))*(1-smooth((abs(this.slide)-.375)/.21))
    const direction=sign(this.slide)
    const trail=power*direction*clamp(.10+this.tune.awd*.15-.22*(abs(this.slide)-.33)
      -.077*(direction*this.omega-.38),0,.19)
    const caster=this.assisted?clamp(align-.094*this.omega+trail,-.56,.56)*sideways*
      (1-.25*abs(this.steering))*(1-.52*highSpeed):0
    const wanted=clamp(this.steering*this.steeringLock+caster,-.615,.615)
    this.steer+=clamp((wanted-this.steer)*(1-Math.exp(-36*h)),-5.6*h,5.6*h)
  }

  /** Forces in body axes. Integrate pose once, in the same contact world as traffic. */
  accelerate(input:Controls,h:number,boost=0){
    const road=this.course.at(this.s)
    this.begin(h,road)
    this.rack(input,h)
    const slope=road.pitch*cos(this.yaw)
    const {drive,resistance}=this.pedals(input,h,slope,boost)
    const {mass:m,wheelbase:wb,front,cg,awd,grip}=this.tune
    const halfTrack=this.stats.axle[0]
    const staticWeight=m*g/Math.sqrt(1+road.pitch**2)
    const weight=staticWeight*this.support
    const frontLoad=clamp(front-this.longitudinal*cg/(g*wb),.18,.84)
    const transfer=this.lateral*cg/(g*2*halfTrack)
    const split=awd?awd+.085*smooth((rollingSlip(this.wheels)-.08)/.35):0
    // Road-speed stability control. Brake the outside front tyre when
    // the rear departs, preserving the driver's ability to induce a slide
    // at low speeds. No alignment to the course or direct yaw injection.
    const yawLimit=.91*g*grip/max(6,this.forward)
    const excess=this.omega-clamp(this.forward*Math.tan(this.steer)/wb,-yawLimit,yawLimit)
    const esc=this.assisted&&!input.handbrake?smooth((this.forward-22)/11)*
      smooth((abs(this.slide)-.019)/.069)*clamp((abs(excess)-.044)*5.6,0,1):0
    let force=0,sideways=0,torque=0,skid=0
    for(let axle=0;axle<2;axle++){
      const a=axle===0
      const z=wb*(a?1-front:-front)
      const normal=weight*(a?frontLoad:1-frontLoad)
      const share=clamp(.5+weight*transfer*(a?front+.035:.965-front)/max(1,normal),.025,.975)
      let shaft=drive*(a?split:1-split)*(1-esc)
      if(this.assisted&&!input.handbrake){
        // Estimate the torque the axle can transmit before either tyre
        // saturates. A spinning rear axle can stay loose under power once
        // a deliberate slide is under way.
        const corner=clamp(abs(this.lateral)/(g*grip),0,1)
        const reserve=Math.sqrt(1-corner**2)
        const spin=max(0,this.wheels[2*axle].slipRatio*sign(shaft),this.wheels[2*axle+1].slipRatio*sign(shaft))
        const budget=normal*grip*(.951-.34*corner)*reserve*(1-.64*smooth((spin-.076)/.092))
        const loose=a?0:smooth((abs(this.slide)-.091)/.078)*smooth((this.speed-6)/5)*(1-smooth((this.forward-25)/10))
        const limited=clamp(shaft,-budget,budget)
        shaft=limited+(shaft-limited)*loose
      }
      const diff=differential(this.wheels[2*axle],this.wheels[2*axle+1],shaft,
        a?.13:.34*this.stats.drift)
      for(let i=0;i<2;i++){
        const side=i*2-1,x=side*halfTrack
        const w=this.wheels[2*axle+i]
        w.steer=a?atan2(wb*sin(this.steer),wb*cos(this.steer)-x*sin(this.steer)):0
        const c=cos(w.steer),s=sin(w.steer)
        w.load=normal*(i===0?share:1-share)
        const u=this.forward-this.omega*x, v=this.right+this.omega*z
        const fwd=c*u+s*v,lat=c*v-s*u
        // Hydraulic bias with per-wheel ABS. The cable handbrake bypasses ABS.
        const absLimit=abs(fwd)>3?1-.92*smooth((-sign(fwd)*w.slipRatio-.104)/.097):1
        // Electronic brake distribution follows the instantaneous contact
        // loads, leaving cornering force on the lightly loaded inner rear.
        const weightShare=clamp(w.load/staticWeight,.055,.51)
        const bias=this.assisted?weightShare*(a?1.06:.88):(a?.323:.177)
        const stability=a&&side*excess<0?esc*w.load*.87:0
        const service=(m*this.brake*13.5*bias+stability)*absLimit
        const brake=service+(!a&&input.handbrake?m*5.6:0)
        const mu=grip*(a?1:1.046)*clamp(1-.087*(w.load*4/staticWeight-1),.85,1.12)
        patch(w,h,fwd,lat,.5*shaft+side*diff,brake,this.wheelMass(a),mu,
          a?.144:.131,a?.883:1.014-.193*this.stats.drift)
        const f=c*w.fx-s*w.fy,r=s*w.fx+c*w.fy
        force+=f;sideways+=r;torque+=z*r-x*f
        skid=max(skid,w.heat)
      }
    }
    this.scrub=damp(this.scrub,skid,15,h)
    const acc=force/m-resistance-g*slope*this.support
    const lat=sideways/m+g*road.pitch*sin(this.yaw)*this.support
    const old=this.forward
    this.forward+=acc*h
    this.right+=lat*h
    this.omega+=torque/this.inertia*h
    // The stop latch holds on hills until sufficient clutch torque is available.
    if(abs(old)<.084&&abs(this.forward)<.15&&abs(this.right)<.13&&abs(this.omega)<.2&&
      (this.load<.012||(this.reversing?acc>=0:acc<=0))){
      this.forward=this.right=this.omega=0
      if(!this.load||input.handbrake)for(const w of this.wheels)w.speed=0
    }
    if(this.brake>.24&&old*this.forward<0)this.forward=0
    this.longitudinal=damp(this.longitudinal,force/m-resistance,12,h)
    this.lateral=damp(this.lateral,sideways/m,12,h)
  }
  finish(h:number){
    if(this.contact>0||this.trafficHit)this.cruise=0
    this.travel+=this.speed*h
    this.spin=(this.wheels[0].distance+this.wheels[1].distance)*.5
    this.slide=-atan2(this.right,max(1.5,abs(this.forward)))*smooth((this.speed-1.5)/6)
    this.rollRate+=(175*(this.lateral*.0044-this.roll)-17*this.rollRate)*h
    this.pitchRate+=(156*(this.longitudinal*.0041-this.pitch)-16*this.pitchRate)*h
    this.roll=clamp(this.roll+this.rollRate*h,-.087,.087)
    this.pitch=clamp(this.pitch+this.pitchRate*h,-.073,.068)
  }
}

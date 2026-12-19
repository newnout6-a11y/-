import {cars,type CarId} from './cars'
import {clamp,damp,smooth,type Course} from './course'
import {Chassis} from './physics/chassis'
import {Wheel,differential,patch,rollingSlip} from './physics/tyres'
import {shoulder} from './physics/guardrails'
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
  private pull=0
  private entryWindow=0
  private minimumPull=0
  private unwind=0
  private cable=false
  private driftSide=0
  private driftAssist=0
  private transition=0
  private shift=0
  private reversing=false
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
  get driftMode(){return this.course.id==='pass'}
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
    this.reversing=false
    this.releaseToCancel=this.pedalDown=false
    this.pull=0
    this.clearDrift()
    this.cable=false
  }
  private pedals(input:Controls,h:number,slope:number,boost:number){
    let gas=clamp(input.gas,0,1),brake=clamp(input.brake,0,1)
    // Accept F while W is still down. A subsequent pedal press always
    // cancels cruise. Brake and handbrake act immediately, even during setup.
    this.pedalDown=gas>.04
    if(!this.pedalDown)this.releaseToCancel=false
    if(brake>.02||input.handbrake||this.pedalDown&&!this.releaseToCancel||this.forward<2.5)this.cruise=0
    const v=this.forward
    // The opposite pedal brakes until walking speed, then takes up drive
    // in the requested direction without a second press or a standstill.
    const reverse=brake>.12&&gas<.035&&!input.handbrake
    const forward=gas>.035&&brake<.035
    if((!this.reversing&&reverse&&v<.55)||(this.reversing&&forward&&v>-.55)){
      this.reversing=reverse
      this.brake=this.throttle=this.shift=0
    }
    if(this.reversing){
      const request=brake
      brake=gas;gas=request
    }
    if(input.handbrake&&(!this.driftMode||this.reversing)){
      // Brake between cars in traffic, or hold still while backing up.
      brake=max(brake,.8)
      gas=0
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
    else if(this.gear<1||speed<.6)this.gear=1
    if(!this.shift&&this.gear>0&&!this.cable){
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
    const free=idle+this.throttle*(this.cable?3800:1050)
    this.rpm=damp(this.rpm,min(this.stats.rpm,max(free,revs*this.stats.rpm)),16,h)
    this.clutch=damp(this.clutch,this.shift>0?.08:1,27,h)
    const power=this.tune.kilowatts*910*(1+boost*.52)
    const drive=min(this.reversing?6.8:this.stats.power*.9*(1+boost*.29),
      power/(m*max(top*.79,shaft)))*(.87+.13*sin(min(revs,1)*Math.PI))
    const governor=1-smooth((revs-.986)/.069)
    this.load=min(request,this.throttle)*this.clutch*governor
    const coast=(.38+1.06*min(1,speed/top))*(1-min(1,request*2))*smooth(speed/1.6)
    // An AWD car can still pull on its front axle with the rear locked.
    // On RWD the clutch opens only while the cable is actually clamped.
    return {drive:drive*m*this.load*(this.reversing?-1:1)*(this.cable?split:1),
      resistance:(drag+coast)*Math.tanh(v*3)}
  }

  private clearDrift(){
    this.entryWindow=this.minimumPull=this.unwind=this.transition=0
    this.driftSide=this.driftAssist=0
  }
  private initiate(input:Controls,h:number){
    this.pull=input.handbrake?this.pull+h:0
    this.cable=input.handbrake&&this.driftMode&&!this.reversing
    if(!this.driftMode||!this.assisted||this.forward<5||this.contact>0){
      this.clearDrift()
      return
    }
    // Let a short tap just before turn-in count, but never start a slide
    // from a straight handbrake pull or from steering alone.
    const turning=abs(input.steer)>.24
    this.entryWindow=this.cable&&!this.driftSide?.1:max(0,this.entryWindow-h)
    const slow=1-smooth((this.speed-11)/11)
    const pulled=this.cable&&this.pull<=h
    if(this.entryWindow>0&&turning||pulled&&(turning||abs(this.omega)>.15)){
      this.driftSide=turning?sign(input.steer):sign(this.omega)
      this.entryWindow=this.unwind=this.transition=0
      // If the driver turns and pulls together, let the front tyres
      // build yaw before releasing the rear axle, especially on AWD.
      const straight=1-smooth(abs(this.omega)/.38)
      this.minimumPull=input.gas>.2&&this.speed>8?.19+.13*slow+.075*straight:0
    }
    if(this.driftSide){
      const power=input.gas>.12&&input.brake<.05
      this.minimumPull=power?max(0,this.minimumPull-h):0
      if(this.minimumPull>0)this.cable=true
      // Maintain wheel lock for the initial kick. On a prolonged pull
      // modulate the rear brake before yaw runs away from the front tyres.
      const rotating=this.slide*this.driftSide>.33&&this.omega*this.driftSide>0
      if(power&&(this.pull>.32+.1*slow||rotating)){
        this.minimumPull=0
        this.cable=false
      }
      const axis=input.steer*this.driftSide
      if(axis>.14||input.handbrake)this.unwind=0
      else this.unwind+=h*(axis<-.1?4:1)
      // A brief countersteer catches the car. A sustained reversal
      // carries the rear slip through centre into the next corner.
      this.transition=power&&axis>.14?max(0,this.transition-h):0
      if(power&&!this.cable&&axis<-.55&&this.steering*this.driftSide<-.5&&
        this.unwind>.65&&this.driftAssist>.6&&this.speed>10){
        this.driftSide=-this.driftSide
        this.transition=.42
        this.unwind=0
      }
      const settled=abs(this.slide)<.043&&abs(this.omega)<.32
      if(!this.cable&&!this.transition&&(settled||this.unwind>1.8))this.driftSide=0
    }
    const target=this.transition?1:this.driftSide?smooth((abs(this.slide)+.106*abs(this.omega)-.065)/.14):0
    this.driftAssist=damp(this.driftAssist,target,target>this.driftAssist?34:11,h)
  }

  private rack(input:Controls,h:number){
    const v=abs(this.forward),cmd=clamp(input.steer,-1,1)
    const returning=abs(cmd)<.02||cmd*this.steering<0
    const f=this.tune.wheelbase*(1-this.tune.front)
    const align=atan2(this.right+this.omega*f,max(v,4.5))
    // On a rolling tyre use a short rack with speed-sensitive lock.
    // Reserve the large countersteer range for a loose rear axle on Hakone.
    if(this.onGrip){
      this.steering=damp(this.steering,cmd,returning?62:39,h)
      const speed=smooth((v-10)/26)
      this.steeringLock=.59/(1+.0066*v*v)+.022
      const steer=this.steering*this.steeringLock
      const limit=.104-.046*speed
      const peak=align+clamp(steer-align,-limit,limit)
      const wanted=steer+(peak-steer)*smooth((v-10)/13)
      this.steer+=clamp(damp(this.steer,wanted,78,h)-this.steer,-8*h,8*h)
      return
    }
    const response=this.assisted?26:19-4*smooth((v-26)/21)
    this.steering=damp(this.steering,cmd,returning?(this.assisted?43:32):response,h)
    const range=.601/(1+.0082*v*v)+.011
    const sideways=smooth((abs(this.slide)-.051)/.22)*smooth((this.forward-3)/5)
    const highSpeed=smooth((v-23)/19)
    // Self-alignment and the extra lock needed to catch the tail act
    // through the front tyres, never through a torque on the body.
    const counter=this.steering*align>0
    const extra=this.assisted?(counter?.36:.16)*(1-.86*highSpeed):Number(counter)
    this.steeringLock=range+(.59-range)*sideways*extra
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
    let wanted=clamp(this.steering*this.steeringLock+caster,-.615,.615)
    if(this.assisted&&this.forward>0){
      // Let the initial steering tap bite even at motorway speed. Once
      // turning, keep the front slip close to the tyre's peak on tarmac.
      const lead=smooth((v-8)/14)*(.02+.039*highSpeed)
      const precision=this.driftSide?0:smooth((v-8)/12)
      const steer=this.steering*min(.61,range+lead)*(1-.18*precision)
      const peak=align+clamp(steer-align,-.151,.151)
      const gripSteer=steer+(peak-steer)*smooth((v-12)/12)
      const drift=this.driftAssist
      wanted=gripSteer+(wanted-gripSteer)*smooth((abs(this.slide)-.09)/.16)
      if(drift>.001){
        // In a slide the requested direction controls the angle. A
        // small slip demand about the moving front patch gives counter-
        // steer without rotating the chassis or looking at the road.
        const side=this.driftSide||sign(this.slide)
        const ask=this.steering*side
        const throttle=smooth((this.throttle-.18)/.65)
        const maintain=1-smooth((this.unwind-.15)/.46)
        const push=max(0,ask)*smooth((v-12)/8)
        const goal=throttle*(.275+.16*ask+.05*push+.042*(this.stats.drift-1)+this.tune.awd*.26)*
          (1-.38*highSpeed)*maintain
        const rate=g*this.tune.grip*(.82+.16*ask)/max(this.speed,8)
        const error=goal-this.slide*side
        const recovery=min(0,ask)*.24-.115*(1-maintain)
        // Delay the catch while crossing centre under power. This only
        // adds front slip while the driver still asks for the new turn.
        const link=smooth(this.transition/.22)*throttle*max(0,ask)
        const slip=.09+.31*error+.29*(rate-side*this.omega)+recovery+.075*link
        const assisted=clamp(align+side*clamp(slip,-.173,.146),-.79,.79)
        wanted+=(assisted-wanted)*drift
      }
    }
    const speed=this.assisted&&!this.driftSide?52:36
    this.steer+=clamp((wanted-this.steer)*(1-Math.exp(-speed*h)),-6.8*h,6.8*h)
  }

  private get onGrip(){
    return !this.driftMode||!this.cable&&!this.driftSide&&this.driftAssist<.01&&abs(this.slide)<.11
  }

  /** Forces in body axes. Integrate pose once, in the same contact world as traffic. */
  accelerate(input:Controls,h:number,boost=0){
    const road=this.course.at(this.s)
    this.begin(h,road)
    this.initiate(input,h)
    this.rack(input,h)
    const slope=road.pitch*cos(this.yaw)
    const {drive,resistance}=this.pedals(input,h,slope,boost)
    const {mass:m,wheelbase:wb,front,cg,awd,grip}=this.tune
    const halfTrack=this.stats.axle[0]
    const staticWeight=m*g/Math.sqrt(1+road.pitch**2)
    const weight=staticWeight*this.support
    const centre=awd?awd+.085*smooth((rollingSlip(this.wheels)-.08)/.35):0
    const split=this.cable&&awd?1:centre*(1-.55*this.driftAssist)
    // Keep the outside tyres loaded through a change of lane. Scale
    // lateral capacity and load transfer together so both axles can turn.
    const onGrip=this.onGrip
    const bite=onGrip?smooth((abs(this.forward)-5)/10):0
    const fast=smooth((abs(this.forward)-10)/26)
    const loaded=smooth((abs(this.lateral)-1)/6)
    const response=bite*(this.driftMode?.62+.4*fast:.78+.64*fast)
    const cornerGrip=1+.18*loaded*(this.assisted?1:bite)+response*max(loaded,smooth(abs(this.steering)*2))
    const rearGrip=1.046+bite*(.11*fast+.2*this.brake)
    const frontLoad=clamp(front-this.longitudinal*cg/(g*wb*(1+response*loaded)),.18,.84)
    const transfer=this.lateral*cg/(g*2*halfTrack*(1+response))
    const offLine=this.course.id==='pass'&&abs(this.x)+this.extent>this.course.spec.half-.17
    // Road-speed stability control. Brake the outside front tyre when
    // the rear departs, preserving the driver's ability to induce a slide
    // at low speeds. No alignment to the course or direct yaw injection.
    const yawLimit=.91*g*grip*(1+response)/max(6,this.forward)
    const excess=this.omega-clamp(this.forward*Math.tan(this.steer)/wb,-yawLimit,yawLimit)
    const esc=this.assisted&&!this.cable?(1-this.driftAssist)*smooth((this.forward-22)/11)*
      smooth((abs(this.slide)-.019)/.069)*clamp((abs(excess)-.044)*5.6,0,1):0
    let force=0,sideways=0,torque=0,skid=0
    for(let axle=0;axle<2;axle++){
      const a=axle===0
      const z=wb*(a?1-front:-front)
      const normal=weight*(a?frontLoad:1-frontLoad)
      const share=clamp(.5+weight*transfer*(a?front+.035:.965-front)/max(1,normal),.025,.975)
      let shaft=drive*(a?split:1-split)*(1-esc)
      if(!this.cable){
        // Estimate the torque the axle can transmit before either tyre
        // saturates. A spinning rear axle can stay loose under power once
        // a deliberate slide is under way.
        const corner=clamp(abs(this.lateral)/(g*grip*min(cornerGrip,1+response)),0,1)
        const reserve=Math.sqrt(1-corner**2)
        const spin=max(0,this.wheels[2*axle].slipRatio*sign(shaft),this.wheels[2*axle+1].slipRatio*sign(shaft))
        const budget=normal*grip*(.951-.34*corner)*reserve*(1-.64*smooth((spin-.076)/.092))
        const loose=a||!this.driftMode?0:this.assisted?
          this.driftAssist*smooth((this.speed-6)/5)*(1-smooth((this.unwind-.15)/.45))*
            (1-smooth((abs(this.slide)-.49)/.14)):
          smooth((abs(this.slide)-.14)/.1)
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
        const bias=onGrip||this.assisted?weightShare*(a?1.06:.88):(a?.323:.177)
        const stability=a&&side*excess<0?esc*w.load*.87:0
        const service=(m*this.brake*13.5*bias+stability)*absLimit
        const brake=service+(!a&&this.cable?m*5.6:0)
        w.gravel=0
        if(offLine){
          const c=cos(this.yaw),s=sin(this.yaw),front=z+this.cog
          const at=this.s+(front*c-x*s)/max(.45,1-road.bend*this.x)
          const across=this.x+front*s+x*c
          const margin=shoulder(at,sign(across))
          if(margin>0)w.gravel=smooth((abs(across)-this.course.edge(at,sign(across))+.11)/.26)*smooth(margin/.26)
        }
        const mu=grip*cornerGrip*(a?1:rearGrip)*clamp(1-.087*(w.load*4/staticWeight-1),.85,1.12)*(1-.44*w.gravel)
        patch(w,h,fwd,lat,.5*shaft+side*diff,brake,this.wheelMass(a),mu,
          a?.144-(.043+.04*fast)*bite:.131-(.062+.027*fast)*bite,a?.883:1.014-.193*this.stats.drift)
        // Rolling resistance is local to the wheel. A tyre in the loose
        // shoulder pulls the car slightly towards that side.
        const drag=w.gravel*w.load*.106/max(1.8,this.speed)
        const f=c*w.fx-s*w.fy-u*drag,r=s*w.fx+c*w.fy-v*drag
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

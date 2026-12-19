import {cars,type CarId} from './cars'
import {Course,clamp,damp,closePassGoal,driftGoal,type Route} from './course'
import {VehicleDynamics,still} from './vehicle'
import {gridOffset} from './hakone'
import {along,closestSight,parkedAt,type Sight} from './tour'
import {Contacts} from './physics/contacts'
import {coneSpan,roadClosure,type Prop,type Zone} from './physics/objects'
import {traffic,type Rival} from './physics/traffic'
import type {Chassis} from './physics/chassis'

export {traffic,coneSpan,type Zone,type Rival}
export const dt=1/120
export type Controls={steer:number;gas:number;brake:number;handbrake:boolean;nitro:boolean;signal:number}
export const neutral=():Controls=>({steer:0,gas:0,brake:0,handbrake:false,nitro:false,signal:0})
export type Incident='marker'|'cone'|'close'|'pass'|'hit'|'rail'|'break'|'gate'|'drift'|'draft'|'launch'|'boost'|'finish'|'lost'
export type Notice={key:Incident,qty:number,at:number}
export type Result={
  route:Route;car:CarId;completed:boolean;time:number;distance:number;score:number;
  close:number;overtakes:number;drift:number;bestDrift:number;place:number;gates:number;combo:number;
  crashes:number;maxSpeed:number;objective:boolean;active:boolean
}

const {abs,min,max,sign,cos}=Math
const wrap=(v:number,n:number)=>((v%n)+n)%n

function zones(course:Course,seed:number){
  const gates:Zone[]=[]
  const pass=course.id==='pass'
  const step=pass?118:course.id==='night'?355:429
  for(let s=pass?153:246;s<course.spec.length-50;s+=step){
    const i=gates.length
    const lane=course.lane(wrap(i*3+seed,course.spec.lanes))
    const x=pass?1.91*sign(course.at(s).bend):clamp(lane,-course.spec.half+2.53,course.spec.half-2.53)
    gates.push({s,x,width:coneSpan,collected:false,expired:false,hit:0,hitAt:-1})
  }
  return gates
}

export class Drive {
  readonly motion:VehicleDynamics
  readonly contacts:Contacts
  private readonly actors:Chassis[]=[]
  readonly vehicles:Rival[]
  readonly gates:Zone[]
  readonly stats
  readonly pose={...still}
  readonly events:Notice[]=[]
  private rowCount:Map<number,Rival[]>=new Map()
  time=0
  distance=0
  offset=0
  speed=0
  odometer=0
  generation=0
  waiting=true
  sightseeing?:Sight
  discovered?:Sight
  destination?:Sight
  stopped?:Sight
  private dwell=0
  private startSight?:Sight
  private signalInput=0
  lateral=0
  yaw=0
  steering=0
  slip=0
  rpm=850
  gear=1
  fuel=.56
  boost=0
  boosting=false
  impact=0
  rank=1
  score=0
  combo=0
  bestCombo=0
  chain=0
  close=0
  passes=0
  drift=0
  driftRun=0
  bestDrift=0
  cleanDrift=0
  bestClean=0
  crashes=0
  maxSpeed=0
  collected=0
  draft=0
  done:Result|null=null
  private grace=0
  private settle=0
  private edgeTime=0
  private blockBoost=false
  private nextGate=0
  private signTime=0
  private signDir=0
  private boostWait=0
  private controlTime=0
  get active(){return this.controlTime>=.32}
  get atRail(){return this.edgeTime>0}
  private draftReady=true
  private lastTip=-10
  constructor(readonly course:Course,readonly car:CarId,seed=45,readonly free=false) {
    this.stats=cars[car]
    this.offset=course.id==='night'?course.lane(1):0
    this.rank=course.id==='bay'?3:1
    if(free&&course.id!=='pass')throw new Error('The open circuit is at Hakone')
    this.motion=new VehicleDynamics(course,car)
    this.vehicles=free?[]:traffic(course,car,seed)
    this.gates=free?[]:zones(course,seed)
    this.contacts=new Contacts(course,this.gates,(p,dv)=>this.hitObject(p,dv))
    this.moveTo(0,course.id==='pass'?gridOffset:this.offset)
    for(const v of this.vehicles){
      if(!this.rowCount.has(v.row))this.rowCount.set(v.row,[])
      this.rowCount.get(v.row)!.push(v)
    }
  }
  moveTo(s:number,x:number,yaw=0){
    this.generation++
    this.contacts.dispose()
    this.events.length=0
    this.motion.set(s,x,yaw)
    this.distance=s;this.offset=x;this.yaw=this.motion.yaw
    this.gear=1;this.rpm=850;this.waiting=true
    this.speed=this.slip=this.lateral=this.impact=this.dwell=this.driftRun=this.steering=0
    this.settle=this.edgeTime=this.signDir=this.signTime=this.signalInput=0
    this.boost=0;this.boosting=this.blockBoost=false;this.grace=0;this.boostWait=0
    Object.assign(this.pose,still,{wheels:this.motion.wheels,heave:0})
    this.sightseeing=this.discovered=this.stopped=undefined
    this.startSight=parkedAt(s,x,0)
    this.departure=this.odometer
  }
  recover(){
    if(this.free){
      this.moveTo(this.distance,0,cos(this.yaw)<0?Math.PI:0)
      return
    }
    // Explicit reset only. Never advance through a gate, freeze the clock,
    // or drop a stationary player under an approaching car.
    const lanes=Array.from({length:this.course.spec.lanes},(_,i)=>this.course.lane(i))
      .sort((a,b)=>abs(a)-abs(b))
    const limit=this.course.id==='pass'?this.distance-50:max(roadClosure+this.stats.hull[1]+.36,this.distance-50)
    for(let s=max(this.distance,limit);s>=limit;s-=5){
      for(const x of lanes){
        if(this.vehicles.some(v=>abs(v.x-x)<v.extent+1.55&&v.s<s+6&&v.s+max(6,v.progress*.8)>s))continue
        if(this.contacts.props.some(p=>abs(p.s-s)<3.1&&abs(p.x-x)<this.stats.hull[0]+.6))continue
        const waiting=this.waiting
        this.moveTo(s,x)
        this.waiting=waiting
        this.chain=this.combo=0
        return
      }
    }
  }
  private departure=0
  private blink=0
  get remaining(){return max(0,this.course.spec.duration-this.time)}
  get sliding(){
    if(!this.motion.driftMode)return false
    // Body sideslip and a saturated rear axle, not a button or a turn timer.
    // Don't score reverse, stationary donuts, spins, wrecks or wall riding.
    const car=this.motion,angle=abs(this.slip)
    const rearSlip=max(car.wheels[2].heat,car.wheels[3].heat)
    return car.forward>7&&this.speed>9&&angle>.14&&angle<1.13&&
      abs(car.omega)<2.25&&rearSlip>.08&&!this.atRail&&!car.trafficHit&&this.grace<=0&&
      (this.free?abs(car.progress):car.progress)>this.speed*.45
  }
  get nextZone(){return this.gates[this.nextGate]}
  // Show only metres already earned. Rounding 349.6 to 350 would show a
  // completed objective but leave the player without the daily bonus.
  get driftMetres(){return Math.floor(this.drift)}
  get objective(){
    return this.course.id==='night'?this.close>=closePassGoal:this.course.id==='pass'?this.driftMetres>=driftGoal:this.rank===1
  }
  private notice(key:Incident,qty=0){
    this.events.push({key,qty,at:this.time})
    if(this.events.length>24)this.events.shift()
  }
  private charge(amount:number){this.fuel=clamp(this.fuel+amount,0,1)}
  private add(key:Incident,value:number,boost:number,complex=true){
    if(complex){
      this.combo=min(10,this.combo+1)
      this.bestCombo=max(this.bestCombo,this.combo)
      this.chain=4.7
    }
    const gained=Math.round(value*(1+max(0,this.combo-1)*.25))
    this.charge(boost)
    this.score+=gained
    this.notice(key,gained)
  }
  private hitObject(p:Prop,dv:number){
    const zone=p.zone
    if(zone&&!zone.collected&&!zone.expired){
      zone.hit=sign(p.x-zone.x)||1
      zone.hitAt=this.time
    }
    this.notice(p.kind==='cone'?'cone':'marker')
    this.impact=max(this.impact,clamp(dv*.005,.015,.16))
  }
  private impactResponse(){
    const car=this.motion
    this.edgeTime=car.contact
    if(car.brokeRail)this.impact=max(this.impact,.43)
    if(car.collisionSpeed<=0&&!car.brokeRail)return
    this.impact=max(this.impact,clamp(car.collisionSpeed*.083,.015,1))
    if(this.grace>0||!car.brokeRail&&car.collisionSpeed<1.05)return
    this.crashes++
    this.chain=this.combo=this.driftRun=0
    this.grace=car.trafficHit?.72:.43
    this.boostWait=.62
    this.notice(car.brokeRail?'break':car.trafficHit?'hit':'rail')
  }
  private nitro(input:Controls,step:number){
    if(!input.nitro)this.blockBoost=false
    if(this.fuel<.006 || (this.fuel<.067 && !this.boosting))this.blockBoost=true
    const boost=!this.blockBoost && input.nitro && input.gas>.1 && this.motion.gear>0 && this.boostWait<=0 && input.brake<.2 && !input.handbrake
    if(boost&&!this.boosting)this.notice('boost')
    this.boosting=boost
    this.boost=damp(this.boost,boost?1:0,boost?7:4,step)
    if(boost)this.charge(-.27*step)
  }
  private standings(step:number){
    let ahead=0,slipstream=false
    for(const v of this.vehicles){
      const e=v.s-this.distance
      if(v.racing){
        if(e>0)ahead++
        if(e>4&&e<26&&abs(v.x-this.offset)<1.95)slipstream=true
      }
      if(abs(e)>13)continue
      const length=this.motion.length+v.length
      if(abs(e)<length){
        const gap=abs(this.offset-v.x)-this.motion.extent-v.extent
        v.clearance=min(v.clearance,gap)
      }
      if(e< -length&&!v.passed){
        v.passed=true
        if(!v.crashed&&this.motion.progress>v.progress+1.5){
          this.passes++
          if(!v.racing&&v.clearance<1.12){
            this.close++
            this.add('close',170+Math.round(this.speed*1.35),.16)
          }else if(v.racing||this.time-this.lastTip>.58){
            this.add('pass',v.racing?330:48,v.racing?.18:.04,false)
            this.lastTip=this.time
          }
        }
      }
    }
    if(this.course.id==='bay'){
      this.rank=ahead+1
      this.draft=clamp(this.draft+(slipstream?.91:-1.56)*step,0,1)
      if(this.draft>=1&&this.draftReady){this.draftReady=false;this.add('draft',120,.23,false)}
      if(this.draft<.03)this.draftReady=true
    }
  }
  private awards() {
    const zone=this.nextZone
    if(zone && this.distance>=zone.s+this.motion.length+.21){
      zone.collected=zone.hit===0&&abs(this.offset-zone.x)<zone.width && this.grace<=0
      zone.expired=!zone.collected
      if(zone.collected){this.collected++;this.add('gate',260,.24)}
      this.nextGate++
    }
    if(this.remaining<1e-9||this.distance>=this.course.spec.length)this.end()
  }
  private driftScore(metres:number,step:number){
    // Link a brief transition to the opposite lock, but discard the open
    // run immediately on a spin, a scrape or a direction change.
    if(this.atRail||this.grace>0||this.motion.trafficHit||this.motion.forward<=0||
      abs(this.slip)>=1.13||abs(this.motion.omega)>=2.25){
      this.driftRun=this.settle=0
      return
    }
    if(this.sliding){
      this.drift+=metres
      this.driftRun+=metres
      this.settle=.37
      this.bestDrift=max(this.bestDrift,this.driftRun)
      if(!this.free){
        this.charge(step*.086)
        this.score+=metres*(3.1+abs(this.slip)*6.3)
      }
    }else if(this.driftRun>0&&this.settle<=0){
      if(this.driftRun>=13&&this.speed>5&&abs(this.slip)<.19){
        if(this.free){
          const run=Math.round(this.driftRun)
          this.cleanDrift+=run
          this.bestClean=max(this.bestClean,run)
        }else this.add('drift',Math.round(this.driftRun*1.7),.026)
      }
      this.driftRun=0
    }
  }
  private display(input:Controls){
    const car=this.motion
    this.distance=car.s
    this.offset=car.x
    this.gear=car.gear
    this.rpm=car.rpm
    this.speed=car.speed
    this.maxSpeed=max(this.maxSpeed,car.speed*3.6)
    this.yaw=car.yaw
    this.lateral=car.roadLateral
    this.steering=car.steering
    this.slip=car.slide
    if(input.signal!==this.signalInput){
      this.signalInput=input.signal
      if(input.signal){this.signTime=this.blink;this.signDir=input.signal}
    }
    if(!input.signal&&this.blink-this.signTime>3.73)this.signDir=0
    this.pose.spin=car.spin
    this.pose.reversing=car.gear<0
    this.pose.steer=car.steer
    this.pose.brake=clamp(car.brake*2+(input.handbrake?1:0),0,1)
    this.pose.heave=car.heave
    this.pose.roll=car.roll
    this.pose.pitch=car.pitch
    this.pose.signal=(this.blink-this.signTime)%.68<.343?this.signDir:0
  }
  private wander(step:number){
    const car=this.motion
    const near=closestSight(car.s)
    const delta=abs(along(car.s,near.s))
    this.sightseeing=delta<=124?near:undefined
    this.stopped=parkedAt(car.s,car.x,car.speed)
    const fromStart=this.odometer-this.departure
    if(this.stopped&&fromStart>4&&
       (near!==this.startSight||fromStart>32)){
      if(this.dwell<.68&&(this.dwell+=step)>=.68){
        this.discovered=near
        if(near===this.destination)this.destination=undefined
      }
    }else this.dwell=0
  }
  tick(input:Controls,step=dt){
    if(this.done||!Number.isFinite(step)||step<=0)return
    if(step>dt+1e-9){
      const n=Math.ceil(step/dt)
      for(let i=0;i<n&&!this.done;i++)this.tick(input,step/n)
      return
    }
    if(this.waiting){
      if(input.gas>=.02||input.brake>.12&&!input.handbrake)this.waiting=false
      else input={...input,gas:0,brake:0}
    }
    if(!this.waiting){
      if(!this.free)step=min(step,this.remaining)
      if(step<=0){this.end();return}
      this.time+=step
    }
    this.blink+=step
    if(!this.waiting&&(abs(input.steer)>.1||input.brake>.12||input.nitro))this.controlTime+=step
    this.grace-=step;this.boostWait-=step
    this.chain=max(0,this.chain-step)
    this.impact=max(0,this.impact-step*2.61)
    this.settle-=step
    if(!this.chain)this.combo=0
    if(!this.free&&!this.waiting)this.nitro(input,step)
    const car=this.motion
    car.accelerate(input,step,this.boosting?this.boost:0)
    if(!this.waiting){
      const actors=this.actors
      actors.length=1;actors[0]=car
      for(const v of this.vehicles){
        if(v.update(step,this.time,car,this.rowCount.get(v.row)!))actors.push(v)
      }
      this.contacts.step(actors,step)
      for(let i=1;i<actors.length;i++)(actors[i] as Rival).afterContact()
    }
    car.finish(step)
    this.display(input)
    this.impactResponse()
    const metres=car.speed*step
    this.odometer+=metres
    if(car.driftMode)this.driftScore(metres,step)
    if(this.free)this.wander(step)
    else if(!this.waiting){
      this.standings(step)
      this.awards()
    }
  }
  dispose(){this.contacts.dispose()}
  private end(){
    const completed=this.distance>=this.course.spec.length
    this.notice(completed?'finish':'lost')
    this.done={route:this.course.id,car:this.car,completed,distance:Math.max(0,Math.round(this.distance)),time:this.time,
      score:Math.round(this.score),close:this.close,overtakes:this.passes,drift:this.driftMetres,
      bestDrift:Math.floor(this.bestDrift),place:this.rank,gates:this.collected,combo:this.bestCombo,
      crashes:this.crashes,active:this.active,maxSpeed:Math.round(this.maxSpeed),objective:this.objective&&completed&&this.active}
  }
}

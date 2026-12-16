import { cars,civilians,type CarId,type Vehicle } from './cars'
import { Course,clamp,damp,random,smooth,type Route } from './course'
import {VehicleDynamics,bodyReach,still} from './vehicle'
import {along,closestSight,parkedAt,type Sight} from './tour'

export const dt=1/120
export type Controls={steer:number;gas:number;brake:number;handbrake:boolean;nitro:boolean;signal:number}
export const neutral=():Controls=>({steer:0,gas:0,brake:0,handbrake:false,nitro:false,signal:0})
export type Incident='cone'|'close'|'pass'|'hit'|'rail'|'gate'|'drift'|'draft'|'launch'|'boost'|'finish'|'lost'
export type Notice={key:Incident,qty:number,at:number}
export type Rival={
  id:Vehicle;index:number;row:number;color:number;distance:number;offset:number;speed:number;
  cruise:number; lane:number; target:number; signal:number; steer:number; brake:number; spin:number;
  racing:boolean; passed:boolean; crashed:boolean; clearance:number; cooldown:number
}
export type Zone={s:number,x:number,width:number,collected:boolean,expired:boolean,hit:number,hitAt:number}
export const coneSpan=2.08
export type Result={
  route:Route;car:CarId;completed:boolean;time:number;distance:number;score:number;
  close:number;overtakes:number;drift:number;bestDrift:number;place:number;gates:number;combo:number;
  crashes:number;maxSpeed:number;objective:boolean;active:boolean
}

const colors=[0xf2f1ef,0x9eaec5,0xa8312f,0x3596b3,0xffb635,0x827c72,0x9eaeae,0x354257,0x418175]
const {abs,min,max,sign,sin,cos}=Math
const wrap = (v:number,n:number)=>((v%n)+n)%n

function trafficCar(track:Course,id:Vehicle,index:number,row:number,distance:number,lane:number,
                    speed:number,cruise:number,color:number,racing=false):Rival {
  return {id,index,row,distance,offset:track.lane(lane),lane,target:lane,speed,cruise,color,signal:0,steer:0,
    brake:0,spin:0,racing,passed:false,crashed:false,clearance:10,cooldown:0}
}

/** All lanes in a wave have identical cruise speeds. A driver may change
 * lane only into the reserved vacant lane in that same wave. */
export function traffic(track:Course,car:CarId,seed:number){
  const vehicles:Rival[]=[]
  const rand=random(seed)
  if(track.id==='night'){
    let dist=61,row=0,open=3
    while(dist<track.spec.length){
      const lanes=[0,1,2,3]
      open=wrap(open+(rand()>.5?1:-1),4)
      const first=row===0
      const candidate=first?[1,3]:lanes.filter(n=>n!==open)
      const count=first?2:row%6===4?3:rand()<.24?1:2
      // Waves stay separated even if the player lets the whole clock run.
      const speed=16.25+rand()*.21
      for(let j=0;j<count;j++){
        const lane=candidate.splice(Math.floor(rand()*candidate.length),1)[0]
        const model=civilians[Math.floor(rand()*civilians.length)]
        vehicles.push(trafficCar(track,model,vehicles.length,row,dist+rand()*2,lane,speed,speed,colors[Math.floor(rand()*colors.length)]))
      }
      dist+=64+rand()*25
      row++
    }
  }else if(track.id==='bay'){
    const rivals:CarId[]=(['mustang','r34','supra','bmw','italia'] as CarId[]).filter(n=>n!==car)
    const velocity=cars[car].speed/3.6
    for(const [i,lane] of [0,2].entries()){
      const key=rivals[i]
      vehicles.push(trafficCar(track,key,i,0,i===0?4.9:1.6,lane,14,velocity*(i===0?.975:.942),cars[key].paint,true))
    }
  }
  return vehicles
}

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
  readonly motion?:VehicleDynamics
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
  crashes=0
  maxSpeed=0
  collected=0
  draft=0
  done:Result|null=null
  private grace=0
  private settle=0
  private shifting=0
  private edgeTime=0
  private blockBoost=false
  private nextGate=0
  private signTime=0
  private signDir=0
  private saveDrift=0
  private boostWait=0
  private driftLeft=0
  private flick=0
  private wheelDown=false
  private controlTime=0
  get active(){return this.controlTime>=.32}
  get atRail(){return this.edgeTime>0}
  private bounced=0
  private draftReady=true
  private lastTip=-10
  constructor(readonly course:Course,readonly car:CarId,seed=45,readonly free=false) {
    this.stats=cars[car]
    this.offset=course.id==='night'?course.lane(1):0
    this.rank=course.id==='bay'?3:1
    if(free){
      if(course.id!=='pass')throw new Error('The open circuit is at Hakone')
      this.motion=new VehicleDynamics(course,car)
      this.moveTo(0,1.81)
    }
    this.vehicles=free?[]:traffic(course,car,seed)
    this.gates=free?[]:zones(course,seed)
    for(const v of this.vehicles){
      if(!this.rowCount.has(v.row))this.rowCount.set(v.row,[])
      this.rowCount.get(v.row)!.push(v)
    }
  }
  moveTo(s:number,x:number,yaw=0){
    if(!this.motion)return
    this.motion.set(s,x,yaw)
    this.distance=s;this.offset=x;this.yaw=this.motion.yaw
    this.gear=1;this.rpm=850;this.waiting=true
    this.speed=this.slip=this.lateral=this.impact=this.dwell=this.driftRun=this.steering=0
    this.settle=this.edgeTime=this.signDir=this.signTime=this.signalInput=0
    Object.assign(this.pose,still)
    this.sightseeing=this.discovered=this.stopped=undefined
    this.startSight=parkedAt(s,x,0)
    this.departure=this.odometer
  }
  private departure=0
  private blink=0
  get remaining(){return max(0,this.course.spec.duration-this.time)}
  get sliding(){return abs(this.slip)>.162 && this.speed>10}
  get nextZone(){return this.gates[this.nextGate]}
  get objective(){
    return this.course.id==='night'?this.close>=5:this.course.id==='pass'?this.drift>=350:this.rank===1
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
  private crash(wall:boolean){
    if(this.grace>0)return
    this.crashes++
    this.chain=this.combo=0
    this.grace=wall?.52:.83
    this.speed*=wall?.73:.51
    this.impact=wall?.57:1
    this.boostWait=.62
    this.fuel*=.92
    this.slip*=.15
    this.driftLeft=this.flick=0
    this.bounced=.24
    this.notice(wall?'rail':'hit')
  }
  private engine(input:Controls,step:number,bend:number) {
    const {stats}=this
    const cap=stats.speed/3.6
    if(!input.nitro)this.blockBoost=false
    if(this.fuel<.006 || (this.fuel<.067 && !this.boosting))this.blockBoost=true
    const boost=!this.blockBoost && input.nitro && input.gas>.1 && this.boostWait<=0 && input.brake<.2 && !input.handbrake
    if(boost&&!this.boosting)this.notice('boost')
    this.boosting=boost
    this.boost=damp(this.boost,boost?1:0,boost?7:4,step)
    if(boost)this.charge(-.27*step)
    const ratio=this.speed/cap
    const throttle=boost?1:clamp(input.gas,0,1)
    const drive=stats.power*(1.19-.27*min(1,ratio))
    const drag=.75+ratio*ratio*(stats.power*.92-.75)
    const braking=clamp(input.brake,0,1)*18+(input.handbrake?5.3:0)
    const lateralDrag=(abs(this.slip)*5.3+this.steering**2*1.25)*min(1,this.speed/22)
    const turnDrag=this.course.id==='pass'?min(11.4,abs(bend)*this.speed**2*.19):0
    const a=drive*throttle*(this.shifting>0?.42:1)-drag-braking+(boost?this.boost*11.8:0)-lateralDrag-turnDrag
    this.speed=clamp(this.speed+a*step,0,cap*(1+.16*this.boost))
    this.maxSpeed=max(this.maxSpeed,this.speed*3.6)
    const changes=[.24,.39,.55,.707,.86,1.02]
    if(this.gear<6&&ratio>changes[this.gear-1]){
      this.gear++
      this.shifting=.138
    }else if(this.gear>1&&ratio<changes[this.gear-2]-.055){
      this.gear--
      this.shifting=.09
    }
    const gearFactor=ratio/changes[this.gear-1]
    const target=1100+(stats.rpm-1100)*min(1,gearFactor)+abs(this.slip)*1230
    this.rpm=damp(this.rpm,clamp(target,920,stats.rpm+150),18,step)
    this.pose.pitch=damp(this.pose.pitch,clamp(a*.0022,-.045,.026),8,step)
    this.pose.brake=damp(this.pose.brake,braking>1?1:0,24,step)
  }
  private steer(input:Controls,step:number,bend:number){
    const pass=this.course.id==='pass', speed=this.speed
    const turn=clamp(input.steer,-1,1)
    const grip=this.stats.grip
    const reversing=turn*this.steering<-.05
    const response=(abs(turn)>.06?reversing?12.6:7.1:14.8)*grip
    this.steering=damp(this.steering,turn,response,step)
    const inertia=clamp(bend*speed*speed,-55,55)
    const speedWeight=smooth((speed-5)/14)
    // A short tap preloads the rear tyres. Give a player using two thumbs
    // time to press steer and handbrake in either order.
    if(input.handbrake&&!this.wheelDown)this.flick=.23
    this.wheelDown=input.handbrake
    this.flick=max(0,this.flick-step)
    const entry=pass&&abs(inertia)>7.4&&abs(this.steering)>.21&&this.steering*bend>0
    const counter=this.slip*turn<-.075
    if((this.flick>0||input.handbrake)&&abs(this.steering)>.12&&!counter&&speed>9){
      this.driftLeft=.84
      this.saveDrift=sign(this.steering)
      this.flick=0
    }else if(entry&&(!counter||!input.handbrake)){
      if(sign(bend)!==this.saveDrift)this.driftLeft=.29
      this.driftLeft=max(.29,this.driftLeft-step)
      this.saveDrift=sign(bend)
    }else this.driftLeft=max(0,this.driftLeft-step*(counter?2.35:1))
    const hold=this.driftLeft>0
    const brakeStrength=input.handbrake?.54:this.driftLeft>.3?.402:entry?.325:.253
    let targetSlip=hold?this.saveDrift*brakeStrength+this.steering*.106:0
    if(counter&&targetSlip*this.slip>0)targetSlip*=.12
    if(this.bounced>0)targetSlip=0
    this.slip=damp(this.slip,targetSlip*speedWeight*this.stats.drift,counter?8.5:hold?6.15:5.4,step)
    const slide=abs(this.slip)
    // Regaining grip gives the player enough authority to link the opposite
    // bend, without flinging the car through two lanes on a small correction.
    const rate=pass?4.3+1.94*smooth((speed-17)/23):8.2+min(2.95,speed*.039)
    const steerForce=min(1,speed/11)*rate*this.steering
    const force=clamp(inertia*(pass?.104:.053)/grip,-5.28,5.28)
    let sideways=steerForce*(1.-(counter?.12:.51)*slide)-force+this.slip*.59
    if(pass&&input.handbrake&&abs(bend)<.006)sideways*=.87
    const room=this.course.spec.half-bodyReach(this.car,this.yaw)-abs(this.offset)
    if(sideways*this.offset>0&&pass){
      // Ease off near a rail. Holding the wrong direction must still result in contact.
      sideways*=.45+.55*smooth((room-.28)/1.25)
    }
    this.lateral=damp(this.lateral,this.bounced>0?0:sideways,grip*(counter?10.9:9.75-5.1*slide),step)
    this.lateral=clamp(this.lateral,-speed*.74,speed*.74)
    this.offset+=this.lateral*step
    const target=Math.atan2(this.lateral,max(6,speed))+.97*this.slip
    this.yaw=damp(this.yaw,clamp(target,-.89,.89),10,step)
    this.rail(step)
    this.pose.steer=clamp(.36*this.steering-.83*this.slip+bend*3.3,-.53,.53)
    this.pose.roll=damp(this.pose.roll,clamp((sideways-this.lateral)*.0049+inertia*.0018,-.055,.055),6.2,step)
    if(input.signal!==0||abs(turn)>.49){
      const dir=input.signal||sign(turn)
      if(dir!==this.signDir)this.signTime=this.time
      this.signDir=dir
    }else if(this.time-this.signTime>.92)this.signDir=0
    this.pose.signal=(this.time-this.signTime)%.56<.29?this.signDir:0
  }
  private rail(step:number){
    const edge=this.course.spec.half-bodyReach(this.car,this.yaw)-.105
    if(abs(this.offset)<=edge)return
    const side=sign(this.offset)
    this.offset=side*edge
    if(this.edgeTime<=0&&this.speed>6)this.crash(true)
    this.edgeTime=.46
    this.lateral=-side*min(3.3,this.speed*.118)
    this.speed*=Math.exp(-.64*step)
  }
  private moveTraffic(step:number){
    let ahead=0,slipstream=false
    for(const v of this.vehicles){
      const gap=v.distance-this.distance
      v.cooldown=max(0,v.cooldown-step)
      v.brake=max(0,v.brake-step)
      if(v.racing){
        const corner=abs(this.course.at(v.distance+26).bend)
        const cap=v.cruise*(1.047-.075*smooth(corner*215)+.025*sin(this.time*.66+v.index))
        const a=(this.stats.power*(1.065-v.index*.037))*(1.-.51*(v.speed/v.cruise)**2)
        v.speed=min(cap,v.speed+a*step)
        // The leader clips the inside of sweeping bends, leaving the other
        // two lanes free. Freeze the line when the player draws alongside.
        const line=clamp(this.course.at(v.distance+58).bend*1080,0,1)
        const target=this.course.lane(v.lane)+(v.index===0?line*3.27:line*-.65)
        const old=v.offset
        if(abs(gap)>17)v.offset=damp(old,target,1.17,step)
        v.steer=clamp((v.offset-old)/(step*max(1,v.speed)),-.12,.12)
        if(gap>0)ahead++
        if(gap>4&&gap<26&&abs(v.offset-this.offset)<1.95)slipstream=true
      }else{
        // Signal for over a second. Never initiate a merge under the player's nose.
        if(v.row>0 && v.row%3===2 && v===this.rowCount.get(v.row)![0] &&
           v.cooldown===0 && gap>101&&gap<129 && v.lane===v.target && !v.crashed){
          const lane=v.lane===0?1:v.lane===3?2:v.lane+(v.row%2?1:-1)
          if(!this.rowCount.get(v.row)!.some(car=>car.target===lane||car.lane===lane)){
            v.target=lane
            v.cooldown=2.92
          }
        }
        if(v.lane!==v.target){
          const dir=sign(v.target-v.lane)
          v.signal=this.time%.6<.31?dir:0
          const amount=smooth(1.-v.cooldown/1.61)
          v.offset=this.course.lane(v.lane)+amount*dir*this.course.spec.lane
          v.steer=dir*.093*sin(amount*Math.PI)
          if(v.cooldown===0){v.lane=v.target;v.signal=0;v.steer=0}
        }
      }
      v.distance+=v.speed*step
      v.spin+=v.speed*step
      if(abs(gap)>12){v.crashed=false;continue}
      const e=v.distance-this.distance
      const lateral=abs(v.offset-this.offset)
      if(abs(e)<3.48)v.clearance=min(v.clearance,lateral)
      const radius=(v.id==='mini'?1.55:v.racing?1.78:1.71)+.38*abs(this.yaw)
      const length=v.id==='mini'?3.81:v.id==='pickup'?4.71:4.29
      if(lateral<radius && abs(e)<length){
        const side=this.offset>v.offset?1:-1
        if(!v.crashed){
          v.crashed=true
          v.brake=.82
          this.crash(false)
        }
        if(abs(e)>3.8&&lateral<radius*.78&&e>=0){
          this.distance=v.distance-length
          this.speed=min(this.speed,v.speed*.9)
        }else{
          const edge=this.course.spec.half-bodyReach(this.car,this.yaw)-.105
          this.offset=clamp(v.offset+side*radius,-edge,edge)
          this.lateral=side*max(abs(this.lateral)*.55,2.3)
        }
      }
      if(e< -length&&!v.passed){
        v.passed=true
        if(!v.crashed && this.speed>v.speed+1.5){
          this.passes++
          if(!v.racing && v.clearance<radius+1.12){
            this.close++
            this.add('close',170+Math.round(this.speed*1.35),.16)
          }else if(v.racing || this.time-this.lastTip>.58){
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
  private awards(metres:number,step:number) {
    const zone=this.nextZone
    if(zone&&!zone.hit&&zone.s-this.distance<=2.7){
      // Sweep both cones against the oriented chassis before scoring the gate.
      for(const side of [-1,1]){
        const x=zone.x+side*zone.width-this.offset,z=zone.s-this.distance
        const c=cos(this.yaw),s=sin(this.yaw)
        if(abs(c*x-s*z)>this.stats.hull[0]+.083||abs(s*x+c*z)>this.stats.hull[1]+.087)continue
        zone.hit=side
        zone.hitAt=this.time
        this.notice('cone')
        break
      }
    }
    if(zone && this.distance>=zone.s){
      zone.collected=zone.hit===0&&abs(this.offset-zone.x)<zone.width && this.grace<=0
      zone.expired=!zone.collected
      if(zone.collected){this.collected++;this.add('gate',260,.24)}
      this.nextGate++
    }
    if(this.sliding && this.grace<=0 && this.edgeTime<=0){
      this.drift+=metres
      this.driftRun+=metres
      this.settle=.37
      this.bestDrift=max(this.bestDrift,this.driftRun)
      this.charge(step*.086)
      this.score+=metres*(3.1+abs(this.slip)*6.3)
    }else if(this.driftRun>0&&(this.settle<=0||this.grace>0)){
      if(this.driftRun>=13 && this.grace<=0)this.add('drift',Math.round(this.driftRun*1.7),.026)
      this.driftRun=0
    }
    if(this.time>=this.course.spec.duration||this.distance>=this.course.spec.length)this.end()
  }
  private wander(input:Controls,step:number){
    const car=this.motion!
    const old=car.travel
    car.tick(input,step)
    if(!this.waiting)this.time+=step
    this.blink+=step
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
    this.impact=max(0,this.impact-step*2.61)
    this.edgeTime=car.contact
    if(car.collisionSpeed>1.45){
      this.impact=clamp(car.collisionSpeed*.087,.093,.76)
      this.crashes++
      this.notice('rail')
    }
    const ds=car.travel-old
    this.odometer+=ds
    if(this.sliding&&!this.atRail){
      this.drift+=ds;this.driftRun+=ds
      this.bestDrift=max(this.bestDrift,this.driftRun)
      this.settle=.39
    }else if((this.settle-=step)<=0||this.atRail)this.driftRun=0
    if(input.signal!==this.signalInput){
      this.signalInput=input.signal
      if(input.signal){this.signTime=this.blink;this.signDir=input.signal}
    }
    if(!input.signal&&this.blink-this.signTime>3.73)this.signDir=0
    this.pose.spin=car.spin
    this.pose.reversing=car.gear<0
    this.pose.steer=car.steer
    this.pose.brake=clamp(car.brake*2+(input.handbrake?1:0),0,1)
    this.pose.roll=car.roll
    this.pose.pitch=car.pitch
    this.pose.signal=(this.blink-this.signTime)%.68<.343?this.signDir:0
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
    if(this.done)return
    if(this.waiting){
      if(input.gas<.02&&!(this.free&&input.brake>.05)){
        if(this.free)this.wander({...input,gas:0,brake:0},step)
        return
      }
      this.waiting=false
    }
    if(this.free){this.wander(input,step);return}
    this.time+=step
    if(abs(input.steer)>.1||input.brake>.12||input.nitro)this.controlTime+=step
    this.grace-=step;this.edgeTime-=step;this.bounced-=step;this.boostWait-=step
    this.chain=max(0,this.chain-step)
    this.impact=max(0,this.impact-step*2.2)
    this.settle-=step;this.shifting-=step
    if(this.chain===0)this.combo=0
    const bend=this.course.at(this.distance+4).bend
    this.engine(input,step,bend)
    this.steer(input,step,bend)
    const metres=this.speed*step*cos(this.slip*.39)
    this.distance+=metres
    this.odometer+=metres
    this.pose.spin+=metres
    this.moveTraffic(step)
    this.awards(metres,step)
  }
  private end(){
    const completed=this.distance>=this.course.spec.length
    this.notice(completed?'finish':'lost')
    this.done={route:this.course.id,car:this.car,completed,distance:Math.round(this.distance),time:this.time,
      score:Math.round(this.score),close:this.close,overtakes:this.passes,drift:Math.round(this.drift),
      bestDrift:Math.round(this.bestDrift),place:this.rank,gates:this.collected,combo:this.bestCombo,
      crashes:this.crashes,active:this.active,maxSpeed:Math.round(this.maxSpeed),objective:this.objective&&completed&&this.active}
  }
}

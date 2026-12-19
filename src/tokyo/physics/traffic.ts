import {cars,civilians,type CarId,type Vehicle} from '../cars'
import {clamp,damp,random,smooth,type Course} from '../course'
import {angle} from '../hakone'
import {handling} from '../vehicle'
import {Chassis} from './chassis'

const {abs,min,max,sign}=Math
const wrap=(n:number,count:number)=>((n%count)+count)%count
const colors=[0xf2f1ef,0x9eaec5,0xa8312f,0x3596b3,0xffb635,0x827c72,0x9eaeae,0x354257,0x418175]
// Half extents in metres, including GLB scale, then estimated laden mass.
const civil={
  sedan:[.97,2.18,1460],pickup:[1.034,2.59,2150],van:[.934,2.305,1960],coupe:[.942,2.12,1330],
  wagon:[.975,2.192,1590],mini:[.804,1.63,925],hatch:[.871,1.978,1210],suv:[1.034,2.306,1820]
} as const

/** Distant traffic follows the timetable. In the player's vicinity every
 * car has mass, yaw inertia and tyre-limited control, also after an impact. */
export class Rival extends Chassis {
  target:number
  signal=0
  steer=0
  brake=0
  spin=0
  passed=false
  crashed=false
  clearance=10
  cooldown=0
  private reaction=0
  private desired=0
  private lookup=0
  private readonly power:number
  constructor(private course:Course,readonly id:Vehicle,readonly index:number,readonly row:number,
              s:number,public lane:number,speed:number,readonly cruise:number,readonly color:number,
              readonly racing=false,private readonly entry?:CarId){
    const tune=handling[id as CarId]
    const [w,l,m]=civil[id as keyof typeof civil]??[...cars[id as CarId].hull,tune.mass]
    super([w,l],m,tune?m*tune.rotationalRadius**2:m*(w*w+l*l)/3)
    // Restrict entries to the selected performance class at the grid.
    // This stays fixed for the race, independent of the human's position.
    const classPower=entry?handling[entry].kilowatts/handling[entry].mass:Infinity
    const factor=clamp(1.8*classPower+.62,.8,.912)
    this.power=min((tune?.kilowatts??94)/m,classPower*factor)*m*795
    this.s=s;this.x=course.lane(lane);this.forward=speed
    this.target=lane
    this.desired=cruise
  }
  get distance(){return this.s}
  get offset(){return this.x}
  update(h:number,time:number,player:Chassis,row:Rival[]){
    const gap=this.s-player.s
    this.cooldown=max(0,this.cooldown-h)
    this.brake=max(0,this.brake-h*2)
    this.reaction=max(0,this.reaction-h)
    if(!this.racing&&this.row%3===2&&this===row[0]&&!this.cooldown&&
       gap>101&&gap<129&&this.lane===this.target&&!this.crashed){
      const lane=this.lane===0?1:this.lane===3?2:this.lane+(this.row%2?1:-1)
      if(!row.some(v=>v.target===lane||v.lane===lane)){
        this.target=lane;this.cooldown=3.32
      }
    }
    if(!this.cooldown)this.lane=this.target
    const change=this.target-this.lane
    this.signal=time%.6<.31?sign(change):0
    const line=this.course.lane(this.lane)+smooth(1-this.cooldown/2.24)*change*this.course.spec.lane
    if(!this.racing&&abs(gap)>145&&!this.crashed){
      this.s+=this.forward*h;this.spin+=this.forward*h
      return false
    }
    this.begin(h,this.course.at(this.s))
    const v=max(0,this.forward)
    if(this.racing&&(this.lookup-=h)<=0){
      this.lookup=.12
      // Braking distance to each upcoming curve. The outside rival takes
      // slightly more margin. Both use the same road as the player.
      this.desired=this.cruise
      for(let ds=0;ds<=v*v/11+45;ds+=8){
        const curvature=abs(this.course.at(this.s+ds).bend)
        const grip=this.entry?min(1,handling[this.entry].grip/1.14):1
        const safe=(6.16-.34*this.index)*grip/max(.0001,curvature)
        this.desired=min(this.desired,Math.sqrt(safe+max(0,ds-18)*11))
      }
    }
    let target=this.desired
    for(const other of row){
      const ds=other.s-this.s
      if(ds>0&&ds<18&&abs(other.x-this.x)<2.06)target=min(target,max(0,other.progress+(ds-7)*1.7))
    }
    if(gap<0&&gap> -19&&abs(this.x-player.x)<2.12)target=min(target,max(0,player.progress+(-gap-6)*1.4))
    const recovery=this.reaction>0
    const launch=this.entry?min(6.1,cars[this.entry].power*.55)-this.index*.27:2.7
    const power=min(launch,this.power/(max(8,v)*this.mass))
    const loss=this.entry?(.17+(this.power/this.mass)*(v**2)/(cars[this.entry].speed/3.6)**3):.00032*v*v
    const ax=clamp((target-v)*1.72,-8,power)-loss
    if(ax< -1.1)this.brake=.9
    const curve=this.course.at(this.s+v*.22).bend
    const heading=angle(Math.atan2(line-this.x,max(4,v*.64))-this.yaw)
    const turn=clamp(curve*v+heading*2.9,-1.45,1.45)
    const yawMax=min(1.4,9.2/max(v,3))
    const wanted=recovery?0:clamp(turn,-yawMax,yawMax)
    this.steer=damp(this.steer,Math.atan2(2.6*wanted,max(5,v)),9,h)
    const tyreLimit=Math.sqrt(max(1,9.75**2-ax**2))
    const lateral=clamp(v*wanted-this.right*5,-tyreLimit,tyreLimit)
    this.omega+=clamp((wanted-this.omega)*(recovery?2.15:8),-4.7,4.7)*h
    this.forward+=(recovery?-clamp(this.forward*1.5,-4,4):ax)*h
    this.right+=lateral*h
    this.spin+=v*h
    if(abs(gap)<74)return true
    this.advance(this.course,h)
    return false
  }
  afterContact(){
    if(this.trafficHit)this.crashed=true
    if(this.collisionSpeed>.6){
      this.reaction=clamp(.13+this.collisionSpeed*.043,.16,1.06)
      this.brake=1
      this.target=this.lane
    }
  }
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
        vehicles.push(new Rival(track,model,vehicles.length,row,dist+rand()*2,lane,speed,speed,colors[Math.floor(rand()*colors.length)]))
      }
      dist+=64+rand()*25
      row++
    }
  }else if(track.id==='bay'){
    const rivals:CarId[]=(['mustang','r34','supra','bmw','italia'] as CarId[]).filter(n=>n!==car)
    const velocity=cars[car].speed/3.6
    for(const [i,lane] of [0,2].entries()){
      const key=rivals[i]
      vehicles.push(new Rival(track,key,i,0,i===0?3.7:1.6,lane,0,velocity*(i===0?.92:.88),cars[key].paint,true,car))
    }
  }
  return vehicles
}

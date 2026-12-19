import { clamp,random,type Frame } from '../course'
import type {Drive} from '../drive'
import {railAt} from '../physics/guardrails'

const {sin,cos,min,max,exp}=Math
const capacity=320
const track=()=>({x:0,y:0,z:0,due:0})
export const haze=0,flame=1,spark=2,dust=3

/** Sample the four contact paths by time and distance. Both slow and fast
 * displays get the same trail. Only the newest sample uses the current pose.
 * Velocities are world space so spent smoke stays behind as the car turns. */
export class Wake {
  readonly position=new Float32Array(capacity*3)
  readonly shape=new Float32Array(capacity*3)
  private readonly velocity=new Float32Array(capacity*3)
  private readonly floor=new Float32Array(capacity)
  readonly effect=new Float32Array(capacity*4)
  private readonly life=new Float32Array(capacity)
  private readonly age=new Float32Array(capacity)
  private readonly energy=new Float32Array(capacity)
  private readonly last=Array.from({length:4},track)
  private readonly rand=random(812197)
  private drive?:Drive
  private generation=0
  private cursor=0
  private previous=0
  private scrape=0
  private fire=0
  private hit=0
  count=0
  clear(){
    if(this.count)this.effect.fill(0)
    this.drive=undefined
    this.count=this.cursor=this.scrape=this.fire=this.hit=0
    for(const p of this.last)p.due=0
  }
  private emit(type:number,x:number,y:number,z:number,vx:number,vy:number,vz:number,strength:number,seconds:number,age=0,ground=y){
    const n=this.cursor++%capacity,i=n*3,j=n*4
    if(this.effect[j+1]===0)this.count++
    this.position[i]=x;this.position[i+1]=y;this.position[i+2]=z
    this.velocity[i]=vx;this.velocity[i+1]=vy;this.velocity[i+2]=vz
    this.age[n]=age;this.life[n]=seconds;this.energy[n]=strength
    this.floor[n]=ground
    this.effect[j+1]=strength;this.effect[j+2]=type;this.effect[j+3]=this.rand()
  }
  update(t:number,d:Drive,p:Frame){
    const elapsed=t-this.previous
    if(this.drive!==d||this.generation!==d.generation||elapsed<0||elapsed>.3){
      this.clear()
      this.drive=d
      this.generation=d.generation
      this.previous=t
    }
    const dt=min(.124,t-this.previous)
    this.previous=t
    const m=d.motion
    const yaw=p.heading+d.yaw
    const c=cos(yaw),s=sin(yaw)
    const vx=s*m.forward+c*m.right,vz=-c*m.forward+s*m.right
    const rnd=this.rand
    for(let k=0;k<4;k++){
      const wheel=m.wheels[k],prev=this.last[k]
      const sign=k%2?1:-1
      const side=sign*d.stats.axle[0]
      const rear=d.stats.axle[1]-(k<2?m.tune.wheelbase:0)
      const x=p.x+side*c-rear*s,z=p.z+side*s+rear*c
      const y=p.y-p.pitch*(rear*cos(d.yaw)+side*sin(d.yaw))
      const sand=wheel.gravel>.08&&d.speed>2
      const force=sand?wheel.gravel*min(1,d.speed/14):
        clamp((wheel.heat-.12)*1.43,0,1)*(k<2?.32:1)
      if(m.support>.13&&force>.04&&dt>0){
        const rate=(sand?min(39,8+d.speed*1.36):min(68,11+d.speed*2.12))*(.39+.61*force)
        const interval=1/rate
        for(;prev.due<dt;prev.due+=interval){
          const a=prev.due/dt
          const away=sign*(.51+rnd()*3.26)
          const drag=.14+rnd()*.19
          const ground=prev.y+(y-prev.y)*a
          this.emit(sand?dust:haze,prev.x+(x-prev.x)*a+sign*.094*c,
            ground+.157+rnd()*.153,prev.z+(z-prev.z)*a+sign*.094*s,
            vx*drag+c*away+.27,1.52+rnd()*2.69,vz*drag+s*away,
            force*(.57+.43*rnd()),(sand?.81:1.29)+rnd()*.53,-prev.due,ground)
        }
        prev.due-=dt
      }else if(dt>0)prev.due=0
      prev.x=x;prev.y=y;prev.z=z
    }
    if(d.boost>.13&&dt>0){
      const [x,y,z]=d.stats.exhaust
      for(;this.fire<dt;this.fire+=1/76){
        this.emit(flame,p.x+c*x-s*(z+.09),p.y+y,p.z+s*x+c*(z+.09),
          vx-s*8,0,vz+c*8,d.boost,.076+rnd()*.029)
      }
      this.fire-=dt
    }else this.fire=0
    const sharp=d.impact>max(.18,this.hit+.09)
    this.hit=d.impact
    // Contact persists briefly across solver steps. A broken panel throws
    // a shower on release. Only continued scraping throws more sparks.
    const metal=railAt(d.course,d.distance,Math.sign(d.offset))!=='wood'
    if(dt>0&&metal&&(d.atRail&&m.contact>.10&&d.speed>4||sharp)){
      const side=m.strikeSide||Math.sign(d.offset)*d.stats.hull[0],f=m.strikeFront
      const x=p.x+c*side+s*f,z=p.z+s*side-c*f
      if(sharp)this.scrape+=9+22*d.impact
      this.scrape+=dt*min(105,d.speed*4.3)
      for(;this.scrape>=1;this.scrape--){
        const throwBack=.06+rnd()*.41
        const lateral=-Math.sign(side)*(.37+rnd()*4.6)
        this.emit(spark,x,p.y+.24+rnd()*.28,z,vx*throwBack+c*lateral,
          rnd()*4.7-.67,vz*throwBack+s*lateral,.82+.18*rnd(),.123+rnd()*.367)
      }
    }else this.scrape=0
    if(!this.count)return
    const decay=exp(-dt*3.3)
    for(let n=0;n<capacity;n++){
      const i=3*n,j=4*n
      if(!this.effect[j+1])continue
      const type=this.effect[j+2],seed=this.effect[j+3]
      const age=(this.age[n]+=dt),remain=1-age/this.life[n]
      if(remain<=0){
        this.count--
        this.effect[j+1]=this.effect[j]=0
        continue
      }
      if(type===spark){
        this.velocity[i+1]-=dt*13.62
        for(let k=i;k<i+3;k++)this.shape[k]=this.velocity[k]
        this.effect[j]=.023+seed*.024
        this.effect[j+1]=this.energy[n]*min(1,remain*2.46)
      }else if(type===flame){
        this.effect[j]=.375+seed*.148
        this.effect[j+1]=this.energy[n]*remain
      }else{
        this.velocity[i]*=decay
        this.velocity[i+2]*=decay
        this.velocity[i+1]=.69+(this.velocity[i+1]-.69)*decay
        const width=(.69+min(.26,age)*5.12+age*1.74)*(.8+.6*seed)
        this.effect[j]=width
        this.effect[j+1]=this.energy[n]*remain/(1+age*1.86)
      }
      for(let k=i;k<i+3;k++)this.position[k]+=min(dt,age)*this.velocity[k]
      if(type!==spark)this.shape[i]=this.position[i+1]-this.floor[n]
    }
  }
}

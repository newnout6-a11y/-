import {attractions} from './locations'
import {roadside,verge} from './infrastructure'
import type {Caldera} from './terrain'
import type {RoadTrees,Seed,Specimen} from './grove'
import {baseEdge,roadEdge,parking,closestSight,along} from '../tour'
import {lap} from '../hakone'
import { Batch,point,type Point } from './batch'
import { Course, random, clamp, smooth } from '../course'
import sheets from '../media/world/canopy.json'

const {sin,cos,PI}=Math
function drop(course:Course,land:Caldera,s:number,side:number,x:number) {
  const u=Math.max(0,x-roadEdge(s,side)),pt=course.at(s,side*x)
  const h=land.height(pt.x,pt.z)-pt.y
  return -.043+smooth((u-.34)/3.53)*(h+.043)+.176*smooth((u-2.2)/2.39)-.64*smooth((u-7)/5.5)
}
const greens=[0xe4dfc6,0xf5e9c0,0xc9d2c3,0xcfd1a7,0xd3c8ae,0xf0e6da]
const fall=[0xf19c60,0xec9656,0xffb246,0xf8c26a,0xc05c32,0xe6d566]
function brush(b:Batch,p:Point,id:number,h:number,a:number,tint:number,rnd:()=>number){
  const [x,y,z]=p
  const width=h*(.83+.38*rnd()),lum=.71+.46*rnd()
  // Understorey uses scanned herbaceous plants. Tilt the second fan
  // outwards to fill the crown of each fern when seen from above.
  for(let k=0;k<2;k++){
    let [u,v,U,V,ratio]=sheets[id]
    if(rnd()<.5)[u,U]=[U,u]
    const angle=a+k*PI*.5
    const dx=cos(angle)*width*ratio*.5,dz=sin(angle)*width*ratio*.5
    const top=y+h*(.92+.162*rnd())
    const q=k?.23:-.23
    b.face([x-dx,y,z-dz],[x+dx,y,z+dz],[x+dx-dz*q,top,z+dz+dx*q],[x-dx-dz*q,top,z-dz+dx*q],
      tint,61,1,1,lum,[u,V,U,V,U,v,u,v])
  }
}
function foliage(b:Batch,course:Course,ground:Caldera,s:number,side:number,rand:()=>number,seeds:Seed[],objects:Specimen[]){
  const edge=roadEdge(s,side)
  const land=(width:number,lift=0)=>{
    const w=width+edge-baseEdge
    return point(course.at(s,side*w),drop(course,ground,s,side,w)+lift)
  }
  const slope=drop(course,ground,s,side,edge+7)
  const place=closestSight(s)
  const stopping=place.side===side&&Math.abs(along(s,place.s))<49
  const local=lap(s+100)-100
  const overlook=side>0&&local>-65&&local<24
  const lake=side>0&&s>2630&&s<4380
  const grass=s>=6050&&s<7890
  const tall=s>5060&&s<5780
  const accent=sin(s*.017+1.76)+.37*sin(s*.061)>.22
  const shade=(autumn=false)=> (autumn?fall:greens)[Math.floor(rand()*6)]
  const add=(width:number,id:number,h:number,warm=false)=>{
    const position=land(width,-.18)
    if(position[1]<-82)return
    const color=shade(warm)
    seeds.push({p:position,species:id,h,angle:rand()*2*PI,color,light:.781+.235*rand(),sun:1})
  }
  // The single close bough on the right frames the sunlit gap seen
  // through the windscreen on the way back to the first turnout.
  if(local===-32&&side===1)add(8.21,3,8.18)
  if(local===-40&&side===1)add(10.82,2,16.84)
  if(local===-44&&side===1)add(13.16,0,14.11)
  if(!stopping&&!overlook){
    const region=.61+.324*cos(s*.018+side*1.1)+.183*sin(s*.054)
    const density=lake?.047:grass?.075+.14*Math.max(0,sin(s*.027)):tall?.97:
      clamp(region+(slope>.5?.28:slope< -1?-.134:0),.103,.968)
    if(rand()<density){
      const id=tall?Math.floor(rand()*3):rand()<(accent?.66:.31)?4+Math.floor(rand()*4):Math.floor(rand()*4)
      const width=tall?7.53+rand()*1.41:(id>2?9.52:8.87)+rand()*3.07
      const h=tall?17.7+rand()*7:id<3?11.98+rand()*7.23:6.77+rand()*4.68
      add(width,id,h,id>3&&accent&&rand()<.58)
    }
    if(rand()<density*.92){
      const leafy=!tall&&rand()<.49
      add(13.14+rand()*3.8,leafy?4+Math.floor(rand()*4):Math.floor(rand()*3),
        (leafy?7.17:11.4)+rand()*7.,leafy&&accent&&rand()<.34)
    }
    if(rand()<density*.46&&slope>-.45){
      add(7.12+rand()*1.69,4+Math.floor(rand()*4),2.73+rand()*2.49,accent&&rand()<.64)
    }
  }
  if(stopping&&!overlook)return
  const bank=!lake&&!overlook
  const meadow=grass&&bank
  const wild=(w:number,t:number,id:number,h:number,shade:number,angle=rand()*2*PI)=>{
    const a=course.at(t,(w+parking(t,side))*side)
    const height=w>17.?ground.height(a.x,a.z)-a.y:drop(course,ground,t,side,w+parking(t,side))
    if(a.y+height< -82.11)return
    const stone=id<7
    const width=h*(.931+rand()*.41)
    objects.push({id,p:point(a,height-(stone?h*.145:.037)),angle,scale:[width,h,width],shade})
  }
  if(bank){
    const pocket=sin(s*.029+side*.72)+.57*cos(s*.093+side)
    if(rand()<(slope>0?.785:.346)&&(!meadow||rand()<.37)){
      const base=6.78+rand()*5.47
      const i=Math.floor(rand()*6)
      const scale=(.45+rand()*.71)*(pocket>.751?1.57:.94)
      wild(base,s+rand()*3.1,i,scale,.85+rand()*.28)
      if(rand()<.62)wild(base+rand()*1.2,s+rand()*3.71,(i+2)%6,scale*.49,.89)
    }
    if(slope>2.48&&s>140&&pocket>.32&&rand()>.36){
      const offset=10.7+rand()*2.8
      const height=1.17+rand()*1.36
      const at=course.at(s,side*(offset+parking(s,side)))
      const angle=at.heading+side*PI*.5+rand()*.24-.12
      // The scan has been cut along its rear. Bury that side in the bank.
      const base=ground.height(at.x,at.z)-height*1.19
      objects.push({p:[at.x,base,at.z],angle,id:6,scale:[height*1.15,height,height*.86],shade:.91})
    }
    if(!meadow&&pocket>-.62)for(let j=0;j<4;j++){
      const id=j===0?15:7+Math.floor(rand()*3)
      const size=(1.27+rand()*1.49)*(id===15?1.47:1.12)
      wild(6.03+rand()*4.32,s+rand()*3.92,id,size,.82+rand()*.26)
    }
    if(!meadow&&pocket>-.19){
      const h=1.2+rand()*1.19
      add(8.19+rand()*5.69,4+Math.floor(rand()*4),h,accent&&rand()<.21)
    }
  }
  const limit=meadow?44:lake?3:overlook?2:21
  for(let j=0;j<limit;j++){
    const area=Math.pow(rand(),1.56)
    const t=s+rand()*4
    const w=5.76+area*(meadow?28.2:13.3)
    const a=course.at(t,(w+parking(t,side))*side)
    let y=w>15.14?ground.height(a.x,a.z)-a.y:drop(course,ground,t,side,w+parking(t,side))
    if(a.y+y<-82.)continue
    const h=(.71+area*.98)*(.66+rand()*.87)*(meadow?1.48:lake?.64:overlook?.17:1.)
    const id=(meadow?0:2)+Math.floor(rand()*2)
    const u=.5+(id%2)*.25+.004,v=.5+Math.floor(id/2)*.25+.004
    const angle=rand()*PI
    const power=.73+.33*rand()
    const x=a.x,z=a.z
    const bottom=a.y+y-h*.209
    for(let k=0;k<2;k++){
      const r=angle+k*PI*.47
      const dx=cos(r)*h*.6,dz=sin(r)*h*.6
      const len=h*(.955+.134*rand())
      const t=.27*rand()
      b.face([x-dx,bottom,z-dz],[x+dx,bottom,z+dz],[x+dx+dz*t,bottom+len,z+dz-dx*t],
        [x-dx+dz*t,bottom+len,z-dz-dx*t],meadow?0xffefcd:0xe1e6d1,88,1,1,power,
        [u,v+.242,u+.242,v+.242,u+.242,v,u,v])
    }
  }
  for(let i=0;i<(overlook?1:5);i++){
    const w=6.32+rand()*3.54
    const id=rand()>.63?13:6
    const h=overlook?.29:meadow?.31:.61+rand()*.71
    brush(b,land(w,-.117),id,h,rand()*PI,0x95b16b,rand)
  }
}
function terrain(b:Batch,course:Course,ground:Caldera,s:number,side:number){
  const bands=[baseEdge-.045,5.53,6.19,7.32,8.51,9.91,11.7,13.21,15.27,18.14]
  const layer=(u:number,z:number)=>point(course.at(u,(z+parking(u,side))*side),drop(course,ground,u,side,z+parking(u,side)))
  const meadow=smooth((s-6050)/89)*smooth((8070-s)/140)
  for(let i=0;i+1<bands.length;i++){
    const l=bands[i],r=bands[i+1]
    const left=layer(s,l),right=layer(s,r),next=layer(s+2,l),end=layer(s+2,r)
    if(i===0){
      b.face(left,right,end,next,0xb3b5a1,50,1,1,.87,[0,s/2,.25,s/2,.25,s/2+1,0,s/2+1])
    }else{
      b.face(left,right,end,next,0xffffff,89,1,1,1,
        [meadow,l-5.53,meadow,r-5.53,meadow,r-5.53,meadow,l-5.53])
    }
  }
}
// The rolled edges of the W-beam and the thin gap beneath it are especially
// visible in the low, long-lens parking shot.
function barrier(b:Batch,course:Course,s:number,side:number){
  const profile=[[.036,.408],[.0,.46],[-.083,.502],[-.083,.547],[-.012,.60],
      [-.012,.635],[-.083,.684],[-.083,.731],[.0,.774],[.036,.829]]
  const at=(ds:number,dx:number,z:number)=>point(course.at(s+ds,(roadEdge(s+ds,side)+.04+dx)*side),z)
  for(let i=1;i<profile.length;i++){
    const [x,h]=profile[i-1],[X,H]=profile[i]
    b.face(at(0,x,h),at(2,x,h),at(2,X,H),at(0,X,H),0xc7c6bd,56,1,.08,.93+.07*cos(i))
  }
  if(s%4!==0)return
  const heading=course.at(s).heading
  b.box(at(0,.125,.37),.125,.904,.137,0xc2c5c0,heading)
  b.box(at(0,.125,.819),.137,.019,.148,0x656b66,heading)
  for(const y of [.472,.615,.752])b.box(at(0,-.036,y),.065,.036,.087,0x6d6f6d,heading)
  if(s%8===0&&s!==0){
    b.bar(at(0,.126,.812),at(0,.126,1.052),.032,0xe2dbc6)
    b.box(at(0,.126,1.05),.14,.14,.075,0xe4ddd2,heading)
    b.box(at(0,.126,1.05),.108,.108,.084,side<0?0xe49a27:0xeeeee2,heading,57)
  }
}
function sign(b:Batch,course:Course,s:number,x:number,h:number,w:number,height:number,id:number,tilt=0){
  const anchor=course.at(s,x)
  const angle=anchor.heading+tilt
  const dx=Math.cos(angle)*w*.5,dz=Math.sin(angle)*w*.5
  const a=anchor.x-.077*Math.sin(angle),c=anchor.z+.077*Math.cos(angle)
  const y=anchor.y+h
  b.face([a-dx,y-height*.5,c-dz],[a+dx,y-height*.5,c+dz],
    [a+dx,y+height*.5,c+dz],[a-dx,y+height*.5,c-dz],0xffffff,64+id)
}
function posts(b:Batch,course:Course,s:number){
  if(s!==0&&Math.abs(along(s,closestSight(s).s))<58)return
  const at=s===0?-3.6:s
  const post=(x:number,h:number)=>{
    const {x:u,y,z}=course.at(at,x)
    const pole=(a:number,t:number):Point=>[u+.043*Math.cos(a),y+t,z+.043*Math.sin(a)]
    for(let k=0;k<10;k++){
      const a=k*PI*.2,c=a+.2*PI
      b.face(pole(a,-.48),pole(c,-.48),pole(c,h),pole(a,h),0xb5b7b8,56)
    }
  }
  if(s===0||s===710||s===1530){
    const a=s===0?Math.PI-.46:0
    const x=s===0?roadEdge(at,1)+.55:-5.58
    post(x,2.42)
    sign(b,course,at,x,2.167,.81,.81,0,a)
    sign(b,course,at,x,1.652,.779,.185,1,a)
  }
  if([60,1440,2510,4130,4680,5990,7380,8470].includes(s)){
    post(-6.48,3.62)
    sign(b,course,s,-6.48,3.2,2.84,1.32,s<3900?3:s<5900?4:s<8100?2:5,-.16)
  }
  if(s>0&&s%360===28){
    post(-6.12,2.36)
    sign(b,course,s,-6.12,2.18,.68,.68,6,-.2)
  }
  const bend=course.at(s).bend
  if(Math.abs(bend)>.012&&s%12===0){
    const side=bend>0?-1:1
    const rail=roadEdge(s,side)+.29
    post(rail*side,1.59)
    sign(b,course,s,rail*side,1.43,.657,.81,side<0?14:15,-.31*side)
  }
  if(s%566===38&&s>60){
    post(6.09,2.1)
    sign(b,course,s,6.09,2.02,1.49,.84,10+Math.floor(s/190)%3,.28)
  }
}
function utilities(b:Batch,course:Course,s:number){
  if(s%40!==0||s<80||s>1850)return
  const side=s<640?-1:s<1280?1:-1
  if(Math.abs(along(s,closestSight(s).s))<68)return
  const at=(k:number,x:number,y:number)=>point(course.at(s+k,side*7.15+x),y)
  const h=8.7
  b.tube(at(0,0,-1.88),at(0,0,h+.3),.145,0xa3977f,9,114,.098)
  b.bar(at(0,-1.18,h-.26),at(0,1.18,h-.26),.087,0x635e51)
  b.bar(at(0,0,h-1),at(0,-.97,h-.26),.045,0x494740)
  for(const x of [-1,0,1]){
    b.bar(at(0,x,h-.24),at(0,x,h),.096,0xb8b7a4)
    if(s===440||s===600||s===1240||s===1840||Math.abs(along(s+40,closestSight(s+40).s))<68)continue
    const a=at(0,x,h),c=at(40,x,h)
    const wire=(k:number):Point=>[a[0]+(c[0]-a[0])*k,a[1]+(c[1]-a[1])*k-.93*4*k*(1-k),a[2]+(c[2]-a[2])*k]
    for(let i=0;i<8;i++)b.bar(wire(i/8),wire((i+1)/8),.022,0x383531)
  }
}
export function ridge(b:Batch,course:Course,start:number,ground:Caldera,grove:RoadTrees){
  const seeds:Seed[][]=[[],[],[],[]]
  const objects:Specimen[][]=[[],[],[],[]]
  const rand=random(71312+start*137)
  for(let s=start;s<start+100;s+=2){
    if(roadside(b,course,s))continue
    for(const side of [-1,1]){
      terrain(b,course,ground,s,side)
      if(!verge(b,course,s,side))barrier(b,course,s,side)
      const section=Math.floor((s-start)/25)
      if(s%4===0)foliage(b,course,ground,s,side,rand,seeds[section],objects[section])
      if(s%6===0){
        const x=roadEdge(s,side)+.48+rand()*.45
        const scale=1.23+rand()*1.81
        objects[section].push({p:point(course.at(s,x*side),-.099),id:10+Math.floor(rand()*5),
          angle:rand()*PI*2,scale:[scale,scale,scale],shade:.86+rand()*.29})
      }
      for(let i=0;i<4;i++){
        const x=roadEdge(s,side)+.1+rand()*.71
        const p=point(course.at(s+rand()*2,x*side),-.058)
        brush(b,p,8+Math.floor(rand()*4),.107+.269*rand(),rand()*PI,rand()<.5?0xd4c997:0xc7cd9e,rand)
      }
    }
    posts(b,course,s)
    utilities(b,course,s)
    if(s%6===0){
      const p=course.at(s)
      b.box(point(p,.009),.107,.016,.069,0xebae33,p.heading,57)
    }
  }
  attractions(b,course,start,ground,seeds,objects)
  for(let i=0;i<4;i++)grove.set(start+i*25,seeds[i],objects[i])
}

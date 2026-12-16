import { Course,random } from '../course'
import { Batch,point,type Point } from './batch'
import { causeway } from './landmarks'

const tau=2*Math.PI
const concrete=0xa6adbb
const steel=0xbbc7cd
const dark=0x485367
const amber=0xff692a
const ice=0x7edffa
const glow=48
const colors=[0x098dff,0xff3518,0x00baff,0xffc28f,0xf92283,0xff2407,0x1fe7ff,0xdeedff,0xee4929,0xf32552,0xff6851,0x8028ff,0x5493ff,0x00ff97,0xf7bb8a,0xff9221]

function abutments(b:Batch,course:Course,start:number,end:number){
  const width=course.spec.half
  const pass=course.id==='pass'
  for(let s=start;s<end;s+=5){
    for(const side of [-1,1]){
      const w=width*side
      const edge=course.at(s,w),back=course.at(s+5,w)
      const inner=course.at(s,w+.35*side),out=course.at(s+5,w+.35*side)
      const h=pass?.23:.76
      b.face(point(edge,-.46),point(back,-.46),point(back,h),point(edge,h),concrete,8,1,.5)
      b.face(point(edge,h),point(back,h),point(out,h),point(inner,h),0xcdd3d8,9,1,.15)
      b.face(point(inner,-1.35),point(out,-1.35),point(out,h),point(inner,h),0x898d92,8,1,.7)
      b.face(point(edge,.075),point(back,.075),point(back,.2),point(edge,.2),dark)
      const r=pass?.62:.97
      b.bar(point(inner,r),point(out,r),pass?.165:.10,steel)
      if(pass)b.bar(point(inner,.42),point(out,.42),.09,steel)
      b.bar(point(inner,.05),point(inner,r+.05),.105,steel)
      if(!pass){
        b.face(point(edge,.61),point(back,.61),point(back,.66),point(edge,.66),0xd8c7a0)
        const shroud=course.id==='night' && ((s>=65 && s%365<80 && side===1)||(s>600&&s%490<115&&side<0))
        if(shroud){
          b.bar(point(inner,.8),point(inner,3.6),.095,steel)
          b.face(point(inner,1.),point(out,1.),point(out,3.5),point(inner,3.5),0x536578,15,2,1)
          b.bar(point(inner,3.5),point(out,3.5),.08,steel)
        }
      }
      const p=point(course.at(s,w-side*.04),pass?.78:.54)
      if(s%10===0){
        const col=pass?amber:side<0?0xff7118:0xf9f6e2
        b.box(p,.08,.11,.23,col,edge.heading,glow,1,1.12)
        if(course.id==='night')b.lamp(p,col,.8,.44)
      }
    }
  }
}

function lantern(b:Batch,course:Course,s:number,side:number){
  const w=course.spec.half
  const base=course.at(s,(w+.31)*side)
  const high=course.id==='pass'?5.65:7.9
  const a=point(base,high-.92),q=point(course.at(s,(w-.66)*side),high-.17)
  const top=point(course.at(s,(w-2.25)*side),high)
  b.box(point(base,1.07),.275,2.14,.275,dark,base.heading,10)
  b.bar(point(base,.9),a,.122,steel)
  b.bar(a,q,.125,steel)
  b.bar(q,top,.11,steel)
  b.bar(point(base,high-1.55),point(course.at(s,(w-.82)*side),high-.17),.045,steel)
  b.box(top,1.28,.168,.425,0x394356,base.heading)
  const em=point(course.at(s,(w-2.25)*side),high-.103)
  const warm=side===1 || course.id==='pass'
  b.box(em,1.13,.064,.334,warm?0xffe9c0:0xe0f4ff,base.heading,glow,1,1.12)
  if(course.id!=='bay'){
    b.lamp([em[0],em[1]-.08,em[2]],warm?0xffab5b:0x6ebdff,9,course.id==='night'?.79:.25)
    b.lamp([em[0],em[1]-.07,em[2]],warm?0xffcc85:0xcdeaff,2.75,.85)
  }
}

export function gantry(b:Batch,course:Course,s:number,finish=false){
  const w=course.spec.half+.2
  const h=finish?5.95:6.66
  const loc=(x:number,y:number,d=0)=>point(course.at(s+d,x),y)
  for(const side of [-1,1]){
    b.bar(loc(side*w,-.31),loc(side*w,h+.64),.31,dark)
    b.box(loc(side*w,.87),.52,1.74,.64,concrete,course.at(s).heading,8)
    b.bar(loc(side*w,h-1.7),loc(side*(w-2),h),.145,steel)
  }
  for(const h1 of [h,h+.55]){
    for(const d of [0,1])b.bar(loc(-w,h1,d),loc(w,h1,d),.123,steel)
  }
  for(let i=0;i<18;i++){
    const x=w*(i/9-1)
    b.bar(loc(x,i%2?h:h+.55),loc(x+w/9,i%2?h+.55:h),.094,steel)
    b.bar(loc(x,h,0),loc(x,h,1),.09,steel)
  }
  if(finish){
    for(let i=0;i<24;i++)for(let j=0;j<3;j++){
      const x=2*w*(i/24-.5)
      b.face(loc(x,h+j*.44-.45,-.22),loc(x+w/12,h+j*.44-.45,-.22),
        loc(x+w/12,h+j*.44-.01,-.22),loc(x,h+j*.44-.01,-.22),(i+j)%2?0xffffff:0x101422,glow)
    }
    b.bar(loc(-w,h-.52,-.22),loc(w,h-.52,-.22),.14,amber,glow,1.42)
    return
  }
  const a=course.at(s).heading
  const ids=course.id==='night'?[18,20,16]:course.id==='bay'?[21,19]:[22,17]
  for(let i=0;i<ids.length;i++){
    const sw=course.id==='night'?4.15:4.35,x=(i-(ids.length-1)*.5)*(sw+.34)
    const p=loc(x,h+.25,-.22)
    b.box(p,sw+.16,sw*.5+.125,.21,dark,a,10)
    b.sign(loc(x,h+.25,-.346),a,sw,sw*.5,ids[i])
    b.sign(loc(x,h+.25,-.094),a+Math.PI,sw,sw*.5,ids[(i+1)%ids.length])
    for(const side of [-1,1]){
      b.bar(loc(x+side*.97,h-.9),loc(x+side*.97,h-.9,-.92),.076,steel)
      b.box(loc(x+side*.97,h-.9,-.93),.63,.085,.19,0xe1f5ff,a,glow)
    }
  }
}

function office(b:Batch,rand:()=>number,x:number,base:number,z:number,w:number,h:number,d:number,detail:boolean,angle=0){
  const tex=(rand()*8)|0
  const brightness=.68+rand()*.46
  const color=rand()>.63?0xf9e7e1:rand()>.48?0xcde4ff:0xf7fffe
  const top=base+h
  const local=(u:number,v:number,t:number):Point=>[x+Math.cos(angle)*u-Math.sin(angle)*t,base+v,z+u*Math.sin(angle)+t*Math.cos(angle)]
  b.box([x,base+h*.5,z],w,h,d,color,angle,tex,16+rand()*11,brightness)
  if(!detail){
    b.box([x,top+.81,z],w*.61,1.62,d*.72,0x4a5467,angle)
    if(h>70)b.lamp([x,top+1.72,z],0xff1a0b,-6,1.2)
    return
  }
  b.box([x,top,z],w+.32,.86,d+.32,0x545e71,angle,9)
  b.box([x,top+1.5,z],w*.55,2.45,d*.48,0x808699,angle,11)
  const accent=rand()<.42?ice:amber
  if(rand()<.52){
    b.box([x,top-.38,z],w+.39,.105,d+.39,accent,angle,glow)
    b.box([x,top-1.53,z],w+.22,.065,d+.22,accent,angle,glow,1,.83)
  }
  for(const i of [-1,1]){
    for(const j of [-1,1]){
      const corner=local(i*w*.5,h*.5,j*d*.5)
      b.box(corner,.39,h,.39,rand()>.8?accent:0x687688,angle,14)
    }
  }
  if(tex>=5){
    for(let y=3.5;y<h;y+=4.35)b.box(local(0,y,0),w+.38,.195,d+.38,0x798999,angle,10)
  }else if(tex<3){
    const count=Math.ceil(w/5)
    for(let i=1;i<count;i++) b.box(local(-w*.5+i*w/count,h*.5,0),.26,h,d+.26,0x636877,angle)
  }
  if(rand()<.55){
    const p=local(.23*w,h+.43,.23*d)
    const l=3+rand()*10
    b.bar(p,[p[0],top+l,p[2]],.17,steel)
    b.lamp([p[0],top+l+.08,p[2]],0xff3322,-4,1)
  }
  if(rand()<.58){
    const id=24+((rand()*8)|0)
    const sw=Math.min(w-1.7,12)
    const sy=top+sw*.25+1
    for(const f of [-1,1])b.bar([x+sw*.37*f,top,z],[x+sw*.37*f,sy,z],.2,dark)
    b.box([x,sy,z],sw+.18,sw*.5+.18,.49,dark,angle)
    b.sign(local(0,sy-base,.26),angle,sw,sw*.5,id)
    b.sign(local(0,sy-base,-.26),angle+Math.PI,sw,sw*.5,id)
  }
}

function lightbox(b:Batch,s:Point,angle:number,h:number,id:number){
  const w=h*.147
  const off=(d:number):Point=>[s[0]-Math.sin(angle)*d,s[1],s[2]+Math.cos(angle)*d]
  b.box(s,w+.11,h+.14,.42,dark,angle,10)
  b.sign(off(.224),angle,w,h,id)
  b.sign(off(-.224),angle+Math.PI,w,h,id)
  const p=off(.29)
  b.lamp([p[0],p[1]+h*.27,p[2]],colors[id],w*4,.16)
  b.lamp([p[0],p[1]-h*.31,p[2]],colors[id],w*4,.18)
}

function tokyo(b:Batch,course:Course,start:number,rand:()=>number){
  for(let s=start;s<start+100;s+=25){
    for(const side of [-1,1]){
      if(side===1 && s>=-250 && s<25)continue
      const angle=course.at(s).heading
      const gap=side===1 && s%500>=300
      if(!gap){
        const w=13+rand()*12,d=13+rand()*10
        const p=course.at(s,side*(23+w*.5+rand()*9))
        const h=27+rand()**2*48
        office(b,rand,p.x,p.y-19,p.z,w,h,d,true,angle)
        if(rand()<.83){
          const q=course.at(s-4,side*(16.9+rand()*2.6))
          const size=6.5+rand()*7
          lightbox(b,point(q,size*.48+rand()*4),angle+.41*side,size,(rand()*16)|0)
          for(const y of [1,size*.86])b.bar(point(q,y),point(course.at(s-4,side*32),y),.13,steel)
        }
      }
      const p=course.at(s,side*(65+rand()*42))
      if(s>0||side<0)office(b,rand,p.x,p.y-27,p.z,22+rand()*9,32+rand()*73,22+rand()*12,false,angle)
    }
  }
  // Parallel elevated transit line. Leave an open view toward the tower at the start.
  if(start%600<=300){
    for(let s=start;s<start+100;s+=10){
      const w=22+4*Math.sin(s/84)
      const h=1.7+1.35*Math.sin(s/90)
      const t=course.at(s,w)
      const p=(k:number,y:number)=>point(course.at(s+k,w),h+y)
      b.bar(p(0,-1.25),p(10,-1.25),2.45,0x586273,9)
      b.bar(p(0,0),p(10,0),.34,steel)
      b.bar(p(0,.52),p(10,.52),.12,0xff9448,glow,.72)
      b.bar(p(0,.84),p(10,.84),.065,steel)
      if(s%30===0)b.box(point(t,h-10),1.82,18,1.65,concrete,t.heading,8)
    }
  }
}

function tower(b:Batch,x:number,y:number,z:number,size:number){
  const points=[[0,42],[.12,23],[.27,12],[.42,8],[.47,7],[.61,5],[.72,4],[.79,2],[.92,1],[1,.35]]
  const order=[[-1,1],[1,1],[1,-1],[-1,-1]]
  function corner(i:number,h:number,r:number):Point{
    const p=order[i%4]
    return [x+p[0]*r*size/333,y+h*size,z+p[1]*r*size/333]
  }
  for(let k=1;k<points.length;k++){
    const [a,u]=points[k-1],[c,v]=points[k]
    const col=k===6||k===8?0xffe5cf:0xff5313
    for(let side=0;side<4;side++){
      b.bar(corner(side,a,u),corner(side,c,v),size*.0054,col,glow,1.27)
      for(let j=0;j<5;j++){
        const f=(t:number,s:number)=>corner(side+s,a+(c-a)*t/5,u+(v-u)*t/5)
        b.bar(f(j,0),f(j+1,1),size*.00168,col,glow,1.3)
        b.bar(f(j,1),f(j+1,0),size*.00168,0xff7f21,glow)
        b.bar(f(j,0),f(j,1),size*.00202,0xff9d26,glow)
      }
    }
    if(k===4||k===7){
      b.box([x,y+size*c,z],size*v*.012,size*.032,size*v*.012,0xffecd7,0,glow)
      b.box([x,y+size*c,z],size*v*.0122,size*.014,size*v*.0122,0xe32a0a,0,glow)
    }
    b.lamp(corner(0,c,v),0xff4415,size*.37,.5)
  }
  b.lamp([x,y+size,z],0xff3729,-size*.21,1.7)
}

function flyover(b:Batch,road:Course,z0:number,h:number,angle:number){
  const p=(d:number,w:number,y:number):Point=>[d*Math.cos(angle)+w*Math.sin(angle),
    h+.0008*d*d+y,z0+d*Math.sin(angle)-w*Math.cos(angle)]
  for(let i=-84;i<84;i+=7){
    for(let j=-1;j<=1;j++)b.bar(p(i,j*2.1,-1.5),p(i+7,j*2.1,-1.5),2.13,0x69707f,8)
    for(const side of [-1,1]){
      b.bar(p(i,3.13*side,-.29),p(i+7,3.13*side,-.29),.42,concrete)
      b.bar(p(i,3.13*side,.07),p(i+7,3.13*side,.07),.106,amber,glow)
      b.bar(p(i,3.13*side,.5),p(i+7,3.13*side,.5),.057,steel)
      b.bar(p(i,3.13*side,.03),p(i,3.13*side,.5),.057,steel)
    }
    if(i%28===14||i%28===-14){
      const [x,,z]=p(i,0,0)
      let overRoad=false
      for(let s=-150;s<240;s+=4){
        const centre=road.at(s)
        if((x-centre.x)**2+(z-centre.z)**2<(road.spec.half+2.4)**2){overRoad=true;break}
      }
      if(!overRoad){
        b.bar(p(i,0,-2),p(i,0,-23),1.88,concrete,8)
        b.bar(p(i,0,-2.6),p(i,0,-4),2.45,concrete,8)
      }
      b.bar(p(i,2.8,0),p(i,2.8,5),.105,steel)
      b.bar(p(i,2.8,5),p(i,1.1,5),.08,steel)
      b.lamp(p(i,1.08,4.94),0xffc488,6,1.2)
    }
  }
}

export function panorama(b:Batch,course:Course){
  const rand=random(3458)
  // The skyline ring surrounds the origin. Reserve a corridor for the
  // approach as well as the curved outbound road, including roof overhangs.
  const corridor=Array.from({length:161},(_,i)=>course.at(i*5-400))
  for(let i=0;i<64;i++){
    const alpha=tau*i/64
    const distance=174+rand()*115
    const x=distance*Math.sin(alpha),z=distance*Math.cos(alpha)
    if(z>0&&x>.34*z&&x<.91*z)continue
    const w=16+rand()*15,h=42+rand()**2*73,d=16+rand()*13
    const clearance=course.spec.half+3+Math.hypot(w,d)*.5
    if(corridor.some(p=>(x-p.x)**2+(z-p.z)**2<clearance**2))continue
    office(b,rand,x,-26,z,w,h,d,false)
  }
  for(let i=0;i<13;i++){
    const p=course.at(-33-i*11,54+rand()*47)
    const open=p.x<1.48*p.z && p.x>.25*p.z
    office(b,rand,p.x,-18,p.z,13+rand()*8,open?22+rand()*8:26+rand()*24,11+rand()*8,true)
  }
  tower(b,101,-7,142,46)
  flyover(b,course,64,8.6,.36)
  flyover(b,course,-110,11,-.49)
  for(let i=0;i<5;i++){
    const p:Point=[28,5.5,5+i*7.05]
    lightbox(b,p,-Math.PI*.57,10,[6,1,2,4,9][i])
    b.bar([28,-15,p[2]],[28,6,p[2]],.34,steel)
  }
}


export function motorway(b:Batch,course:Course,start:number){
  const rand=random(30488+(start/100)*312141)
  abutments(b,course,start,start+100)
  for(let t=start;t<start+100;t+=5)if(t%30===0){
    lantern(b,course,t,t%60===0?1:-1)
    if(course.id==='night')lantern(b,course,t,t%60===0?-1:1)
  }
  if(start%300===0 && Math.abs(start+78-course.spec.length)>120)gantry(b,course,start+78)
  if(course.id==='night')tokyo(b,course,start,rand)
  else causeway(b,course,start,rand)
}

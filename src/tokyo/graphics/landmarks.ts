import { Batch, point, type Point } from './batch'
import { Course } from '../course'

const {sin,cos,PI}=Math
function pine(b:Batch,p:Point,h:number,random:()=>number) {
  const [x,y,z]=p
  b.bar(p,[x,y+h*.76,z],h*.029,0x543c32)
  const needles=[0x16433c,0x344533,0x22503d,0x45512a,0x35684a][Math.floor(random()*5)]
  const angle=random()*PI
  for(let t=0;t<3;t++){
    const k=(.235-t*.045)*h
    const Y=y+h*(.18+t*.215)
    const top:Point=[x,Y+.45*h,z]
    const v=(i:number):Point=>[x+k*cos(i*.4*PI+angle+t),Y+(i%2)*h*.058,z+k*sin(i*.4*PI+angle+t)]
    for(let i=0;i<5;i++) b.face(v(i),v((i+1)%5),top,top,needles,13,1,1,2.1+t*.38)
  }
}
function gate(b:Batch,course:Course,s:number,w:number,h:number) {
  const p=(x:number,y:number)=>point(course.at(s,w+x),y)
  for(const i of [-1,1]){
    b.bar(p(i*h*.48,-1),p(i*h*.42,h),.13*h,0xf45521)
    b.bar(p(i*h*.48,-1),p(i*h*.47,h*.2),.14*h,0x1a1720)
    b.bar(p(i*h*.62,h),p(i*h*.82,h*1.06),.09*h,0x1e1721)
  }
  b.bar(p(-h*.62,h),p(h*.62,h),.094*h,0x1d1824)
  b.bar(p(-h*.62,h*.94),p(h*.62,h*.94),.074*h,0xff5424)
  b.bar(p(-h*.58,h*.72),p(h*.58,h*.72),.073*h,0xe42a13)
  b.bar(p(0,h*.72),p(0,h),.125*h,0x462319)
}
export function hillside(b:Batch,course:Course,start:number,rand:()=>number){
  for(let s=start;s<start+100;s+=5){
    const wallSide=Math.sin((s+20)/260)>0?1:-1
    for(const side of [-1,1]){
      const lift=side===wallSide?1:-1
      const land=(k:number,x:number,y:number)=>point(course.at(s+k,x*side),y)
      const a=land(0,6,-.14),c=land(5,6,-.14)
      const p=land(0,10,2*lift),q=land(5,10,2*lift)
      const r=land(0,23,12*lift),t=land(5,23,12*lift)
      b.face(a,c,q,p,0x999482,8,1,.8)
      b.face(p,q,t,r,0x76a772,13,1,2,1.46)
      if(lift===1){
        if(rand()<.94)pine(b,land(0,9+rand()*3,0),5+rand()*8,rand)
        pine(b,land(0,17+rand()*4,7),8+rand()*9,rand)
      }else if(rand()<.42)pine(b,land(0,10,-4),4+rand()*5,rand)
      if(s%15===0&&Math.abs(course.at(s).bend)>.009&&course.at(s).bend*side<0){
        const p=land(0,6.2,1.62)
        const a=course.at(s).heading-side*.36
        b.box(p,1.1,1.08,.12,0xffb526,a,48,1,.93)
        const at=(x:number,y:number):Point=>[p[0]+x*cos(a)-.08*sin(a),p[1]+y,p[2]+x*sin(a)+.08*cos(a)]
        for(const j of [-1,1])b.bar(at(side*.22,j*.44),at(-side*.18,0),.185,0x141823)
        b.bar(land(0,6.2,-.2),p,.085,0xb5b7b8)
      }
    }
  }
  if(start%300===0)gate(b,course,start+37,-8.8,5.5)
  if(start%500===0)gate(b,course,start+72,0,7.4)
  for(const side of [-1,1]){
    for(let i=0;i<6;i++){
      const z=-start-i*20
      const a=course.at(start+50)
      const x=a.x+side*(155+rand()*164)
      const y=a.y+17+rand()*51
      b.face([x,a.y-99,z-120],[x,a.y-99,z+120],[x+side*58,y,z+10],[x+side*46,y-2,z-6],0x475369,13,8,6,1.5)
    }
  }
}

export function causeway(b:Batch,course:Course,start:number,rand:()=>number){
  for(let s=start;s<start+100;s+=10){
    const a=course.at(s),k=course.at(s+10)
    b.face([a.x-680,-14,a.z+2],[a.x+680,-14,a.z+2],[k.x+680,-14,k.z-2],[k.x-680,-14,k.z-2],0xffffff,49)
    for(const side of [-1,1]){
      const loc=(t:number,y:number)=>point(course.at(t,side*7.28),y)
      const y=(t:number)=>4+26*(Math.abs(((t+1600)%200)-100)/100)**2
      b.bar(loc(s,y(s)),loc(s+10,y(s+10)),.34,0xe1644e)
      b.bar(loc(s,0),loc(s,y(s)),.086,0xc2c9cf)
      if(s%200===0){
        b.box(loc(s,7.9),1.74,40.2,3.12,0xdf4b2f,a.heading,10)
        b.box(loc(s,29.3),1.8,5.7,3.18,0xf2f3f2,a.heading,10)
        b.box(loc(s,32.5),1.83,.7,3.18,0xe74121,a.heading)
        for(let i=0;i<3;i++){
          b.bar(loc(s,11+i*8),point(course.at(s,0),11+i*8),1.34,0xde512d)
          b.bar(loc(s,11+i*8),point(course.at(s,0),15+i*8),.71,0xd8402d)
        }
      }
    }
  }
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      const p=course.at(start+i*28,side*(154+rand()*94))
      const h=18+rand()**2*94
      b.box([p.x,h*.5-14,p.z],26,h,26,0xe9f2ff,0,(rand()*8)|0,21)
      b.box([p.x,h-13,p.z],20,2,21,0x8e9eab)
    }
    if(start%300===0){
      const p=course.at(start+52,side*77)
      b.box([p.x,-11.7,p.z],16,5,58,0x233047,p.heading)
      b.box([p.x,-5.2,p.z+16],11,11,9,0xe5e7ed,p.heading)
      for(let i=0;i<4;i++)for(let j=0;j<3;j++)
        b.box([p.x+j*4-4,-7.2,p.z-22+i*8],3.86,4.6,7.9,
          [0x188ac0,0xdc5632,0xd19a3c,0x1e526e][(rand()*4)|0],0,15)
    }
  }
}

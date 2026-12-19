import {Batch,point,type Point} from './batch'
import {type Course,clamp} from '../course'

/** The suspension spans use the proportions published by the operator of
 * the Rainbow Bridge. Deck width, approaches and the bay are fictional. */
export const seaLevel=-41
export const firstTower=42,secondTower=firstTower+570
export const anchorage=firstTower-114,landing=secondTower+114
const crown=seaLevel+126
const ivory=0xe0dfd9,paint=0xc8d0d1,slate=0x65717c,ash=0x91999b
const main=0xd7dcde

export function cableHeight(s:number){
  if(s<firstTower||s>secondTower){
    const t=clamp((s<firstTower?s-anchorage:landing-s)/114,0,1)
    return 1.33+(crown-3.51)*t*(.84+t*.16)
  }
  const u=(s-firstTower)/570*2-1
  return 11.8+(crown-13.98)*u*u
}

// Large members have chamfered corners. Keep the same section at the welds
// so the shallow highlights run along the entire length of each pier.
function mast(b:Batch,s:number,side:number){
  const section=(y:number,w:number,d:number)=>{
    const x=side*(10.34-.018*y),z=-s,bevel=.246
    return [[x-w+bevel,y,z+d],[x+w-bevel,y,z+d],[x+w,y,z+d-bevel],[x+w,y,z-d+bevel],
      [x+w-bevel,y,z-d],[x-w+bevel,y,z-d],[x-w,y,z-d+bevel],[x-w,y,z+d-bevel]] as Point[]
  }
  const skin=(bottom:Point[],top:Point[],col:number,tag=14)=>{
    for(let i=0;i<8;i++)b.face(bottom[i],bottom[(i+1)%8],top[(i+1)%8],top[i],col,tag)
  }
  let lower=section(-10,1.9,3.1)
  for(const height of [-2,8,15,21,27,33,39,45,51,57,63,69,75,crown-2]){
    const w=1.699-height*.0063,d=2.79-height*.012
    const next=section(height,w,d)
    skin(lower,next,ivory)
    lower=section(height+.063,w+.014,d+.014)
    skin(next,lower,ash)
  }
  const x=side*(10.34-.018*(crown-2))
  b.box([x,crown-1.25,-s],2.82,2.33,4.92,paint,0,10)
  b.box([x,crown-.02,-s],3.22,.19,5.06,slate)
  b.box([side*10.4,-9.33,-s],4.91,6,7.57,ash,0,8)
  b.box([side*10.4,-25.34,-s],6.89,28.33,9.69,0x818688,0,8)
  b.box([side*10.4,-39.48,-s],11.2,5,15.97,ash,0,10)
  b.box([side*10.4,-37.03,-s],11.3,.36,16.06,0xdec4a3)
  b.lamp([x,crown+.28,-s],0xff331f,-4,1.48)
  for(const face of [-1,1]){
    // Rounded haunches under the transverse beams.
    for(const y of [19,49,crown-4.65]){
      const edge=10.34-y*.018-(1.699-y*.0063)
      const z=face*(y<21?1.87:1.5)-s
      const v=(a:number):Point=>[side*(edge-3.13+3.24*Math.cos(a)),y-3.02+3.11*Math.sin(a),z]
      for(let i=0;i<7;i++){
        const p=v(i*Math.PI/14),q=v((i+1)*Math.PI/14)
        b.face(p,q,[side*(edge+.13),y+.11,z],[side*(edge+.13),p[1],z],paint)
        if(face>0)b.face(p,q,[q[0],q[1],-2*s-z],[p[0],p[1],-2*s-z],0x969fa7)
      }
    }
    for(const y of [5.4,12.9,31,58]){
      const x=side*(10.34-.018*y)
      const z=face*(2.92-y*.012)-s
      b.box([x,y,z],1.31,.23,.38,slate)
      b.box([x,y+.125,z+face*.11],.82,.22,.32,paint)
    }
  }
}

function pylon(b:Batch,s:number){
  for(const sign of [-1,1])mast(b,s,sign)
  for(const y of [19,49,crown-4.65]){
    const width=21-y*.036
    const d=y<21?3.74:3
    b.box([0,y+1.146,-s],width,2.31,d,paint)
    for(const face of [-1,1]){
      const z=-s+face*(d*.5+.02)
      b.box([0,y+2.29,z],width,.164,.092,ivory)
      b.box([0,y+.045,z],width,.215,.093,ivory)
      for(let i=-4;i<=4;i++)b.box([i*1.51,y+1.16,z],.021,1.93,.04,ash)
    }
    b.box([0,y-.016,-s],width,.04,d,0x697985)
    b.bar([-width*.5,y+2.96,-s],[width*.5,y+2.96,-s],.079,slate)
    for(let i=-4;i<=4;i++)b.bar([i*1.97,y+2.28,-s],[i*1.97,y+3,-s],.067,slate)
  }
}

export function suspension(b:Batch,course:Course){
  for(const s of [firstTower,secondTower])pylon(b,s)
  for(const side of [-1,1]){
    const cable=(s:number):Point=>[side*(8.12+.71*cableHeight(s)/83),cableHeight(s),-s]
    for(const [a,end,n] of [[anchorage,firstTower,10],[firstTower,secondTower,50],[secondTower,landing,10]]){
      for(let i=0;i<n;i++){
        const s=a+(end-a)*i/n,next=a+(end-a)*(i+1)/n
        const u=cable(s),v=cable(next)
        b.tube(u,v,.366,main,10)
        const top=(p:Point):Point=>[p[0],p[1]+1.32,p[2]]
        b.bar(top(u),top(v),.061,ash)
        b.bar(u,top(u),.061,ash)
        if(i===0)continue
        const h=course.at(s).y
        b.tube([u[0],h-1.7,-s],u,.077,0x626970,6)
        b.tube([u[0],h-.29,-s],[u[0],h+1.36,-s],.19,ivory,8)
        b.tube([u[0],h+1.28,-s],[u[0],h+1.52,-s],.216,slate,8)
        const collar=(k:number)=>u.map((x,j)=>x+(v[j]-x)*k) as Point
        b.tube(collar(-.027),collar(.027),.407,0x8c9293,10)
        b.tube([u[0],u[1]-.84,-s],u,.136,ash,6)
      }
    }
    for(const s of [anchorage,landing]){
      const p=course.at(s,side*9.91)
      b.box(point(p,-19.63),5.55,42.7,14.33,0xa9a59c,0,8,8)
      b.box(point(p,1.96),5.5,.55,14.33,paint)
    }
  }
}

export function causeway(b:Batch,course:Course,start:number){
  // Service deck, inspection walk, drainage pipes, and concrete box girders.
  for(let s=start;s<start+100;s+=10){
    b.face(point(course.at(s,-7),-1.1),point(course.at(s,7),-1.1),
      point(course.at(s+10,7),-1.1),point(course.at(s+10,-7),-1.1),0x646971,8)
    if((s<=anchorage-12||s>=landing+12)&&s%50===0){
      b.bar(point(course.at(s),-2.35),point(course.at(s),-48),3.12,0x8c929b,8)
    }
    for(const side of [-1,1]){
      const p=(t:number,x:number,h:number)=>point(course.at(s+t,x*side),h)
      b.face(p(0,7.01,-1),p(10,7.01,-1),p(10,7.01,-2.74),p(0,7.01,-2.74),0x808793,8,2,1)
      b.bar(p(0,7.6,-1.26),p(10,7.6,-1.26),.313,paint)
      if(s>anchorage-12&&s<landing+12){
        b.bar(p(0,8.18,-1.53),p(10,8.18,-1.53),.79,paint)
        b.bar(p(0,8.38,-7.18),p(10,8.38,-7.18),.63,main)
        b.bar(p(0,8.32,-7.18),p(0,8.18,-1.53),.416,paint)
        b.bar(p(0,8.39,-7.18),p(10,8.18,-1.53),.318,paint)
        b.bar(p(0,8.18,-1.53),p(10,8.39,-7.18),.278,ash)
        b.bar(p(0,8.21,-.64),p(10,8.21,-.64),.107,slate)
        b.bar(p(0,8.14,-.62),p(0,8.14,-1.59),.09,slate)
      }else if(s%50===0){
        b.bar(p(0,0,-4.3),p(0,5.72,-2.05),1.31,paint,8)
      }
    }
  }
}

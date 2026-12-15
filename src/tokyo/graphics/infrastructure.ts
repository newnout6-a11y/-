import { Batch,point,type Point } from './batch'
import { type Course,clamp } from '../course'
import { sights,roadEdge,rollingBridge,tunnel,closestSight,along } from '../tour'

const {sin,cos,PI,abs}=Math
const steel=0x983e30,vermilion=0xd14e36,trim=0x672926
const iron=0x323737,concrete=0xc7c1af

/** One enamel face on a folded metal back. Using the material on the
 * face itself avoids fighting the backboard at long viewing distances. */
export function panel(b:Batch,pos:Point,angle:number,width:number,height:number,id:number,frame=iron,depth=.067){
  b.box(pos,width,height,depth,frame,angle,14,5,1,id)
}

function verge(b:Batch,course:Course,s:number,side:number){
  const k=course.at(s).heading
  const at=(i:number,w:number,z:number)=>point(course.at(s+i,side*(roadEdge(s+i,side)+w)),z)
  const turn=closestSight(s)
  const parking=side===turn.side&&abs(along(s,turn.s))<49
  const lake=side>0&&s>2730&&s<4416
  const cedar=s>4950&&s<5734
  const open=s>6126&&s<6844
  const scenic=side<0&&(s>1186&&s<1862||s>2210&&s<=2670||s>4388&&s<4910)
  if(!parking&&!lake&&!cedar&&!open&&!scenic)return false
  const height=parking?.151:lake?.218:.136
  // Stone drainage channel with a return lip and an iron inlet.
  const corners=[[-.074,-.08],[-.074,height-.04],[-.047,height],[.25,height],[.28,-.12]]
  for(let i=1;i<corners.length;i++){
    const [x,y]=corners[i-1],[u,v]=corners[i]
    b.face(at(0,x,y),at(2,x,y),at(2,u,v),at(0,u,v),0xe2e0cd,115,.93,.17)
  }
  if(s%18===0){
    b.face(at(.48,-.51,.01),at(.48,-.102,.01),at(1.24,-.102,.01),at(1.24,-.51,.01),0x939089,147)
    b.bar(at(.47,-.063,.077),at(1.25,-.063,.077),.052,0x585852)
  }
  if(parking){
    const length=turn.id==='cedars'?4.36:turn.id==='lake'?9.26:turn.id==='sky'||turn.id==='fuji'?11.39:0
    if(abs(along(s+1,turn.s))<length||turn.id==='workshop'||turn.id==='tea'||turn.id==='pier')return true
  }
  if(lake||parking){
    // Fine dark rails leave the waterline visible.
    for(const [h,radius] of [[.462,.025],[.695,.023],[.903,.049]]){
      b.tube(at(0,.134,h),at(2,.134,h),radius,0x544943,6)
    }
    b.box(at(0,.136,.543),.09,.807,.11,0x50483e,k)
    b.box(at(0,.136,.907),.128,.085,.144,0x736451,k)
    if(s%12===0)b.box(at(0,.133,.688),.134,.077,.157,0xd4be87,k,57)
  }else if(cedar||scenic){
    if(cedar&&side>0){
      // Dark cedar posts and two staggered rails.
      if(s%4===0){
        b.tube(at(0,.248,-.31),at(0,.248,.871),.106,0x735341,9,102)
        b.box(at(0,.248,.871),.179,.064,.179,iron,k)
      }
      for(const h of [.41,.736])b.bar(at(0,.167,h),at(2,.167,h),.089,0x674d3c,102)
    }else{
      const h=scenic?.479+.785*(.5+.5*cos(s*.052)):.316
      const H=scenic?.479+.785*(.5+.5*cos((s+2)*.052)):.316
      const p=at(0,.43,h),q=at(2,.43,H)
      const u=(s%6)/6
      b.face(at(0,.317,-.36),at(2,.317,-.36),q,p,0xbabcad,scenic?100:107,1,1,1,
        [u,1,u+1/3,1,u+1/3,.91-H/3,u,.91-h/3])
      b.bar(p,q,.118,0x92928a,115)
    }
  }else if(s%12===0){
    b.tube(at(0,.28,-.31),at(0,.28,1.),.061,0xe6e5d8)
    b.tube(at(0,.28,.67),at(0,.28,.916),.064,0x32373a)
    b.box(at(0,.28,.807),.104,.101,.151,0xf8d479,k,57)
  }
  return true
}

function bridge(b:Batch,course:Course,s:number){
  const a=rollingBridge[0]-1,end=rollingBridge[1]
  const k=course.at(s).heading
  const p=(u:number,x:number,y:number)=>point(course.at(s+u,x),y)
  const rib=(u:number,side:number,h:number,offset=0)=>p(u,side*(5.917+offset),h)
  b.face(p(0,-6.43,-.07),p(0,6.43,-.07),p(2,6.43,-.07),p(2,-6.43,-.07),0x8b8781,114,2,.4)
  b.face(p(0,-6.43,-1.21),p(2,-6.43,-1.21),p(2,6.43,-1.21),p(0,6.43,-1.21),0x827a74,114,2,.4)
  const arch=(x:number)=>clamp(1-((x-570)/74)**2,0,1)*18.4
  for(const side of [-1,1]){
    const at=(ds:number,x:number,y:number)=>p(ds,x*side,y)
    b.face(at(0,6.43,-1.21),at(2,6.43,-1.21),at(2,6.43,-.07),at(0,6.43,-.07),steel,93,1,.5)
    b.face(at(0,4.977,-.18),at(2,4.977,-.18),at(2,4.977,.182),at(0,4.977,.182),concrete,115,1,.2)
    b.face(at(0,4.977,.182),at(2,4.977,.182),at(2,6.36,.182),at(0,6.36,.182),0xb3afa4,114,.83,.62)
    for(const h of [.452,.711,.957])b.bar(at(0,5.22,h),at(2,5.22,h),h>.9?.14:.075,vermilion,93)
    b.box(at(0,5.242,.561),.122,.827,.14,steel,k,93)
    b.box(at(0,5.241,.241),.21,.158,.26,trim,k,93)
    if(s%10===0)b.box(at(0,5.211,.758),.177,.081,.187,0xf2d39e,k,57)
    if(s===a||s===end-2){
      b.box(at(1,5.684,.716),1.176,1.614,1.073,concrete,k,100,2.9)
      b.box(at(1,5.684,1.55),1.357,.186,1.265,0x666965,k,115)
      panel(b,at(s===a?.44:1.56,5.686,.971),s===a?k:k+PI,.961,.348,126)
    }
    if(s>=496&&s<644){
      const y=arch(s),z=arch(s+2)
      const v=rib(0,side,y),w=rib(2,side,z)
      b.bar(v,w,.779,vermilion,93)
      for(const h of [-.35,.35]){
        for(const dx of [-.374,.374]){
          b.bar(rib(0,side,y+h,dx),rib(2,side,z+h,dx),.105,steel,93)
        }
      }
      if((s-496)%8===0&&y>1.1){
        b.tube(rib(0,side,.23),rib(0,side,y),.059,0x544440)
        for(const t of [.554,y-.699])b.tube(rib(0,side,t-.27),rib(0,side,t+.27),.121,steel,8,93)
        b.box(rib(0,side,.28),.52,.47,.54,steel,k,93)
        b.box(rib(0,side,y),.852,.828,.72,steel,k,93)
      }
      if((s-512)%16===0&&s>=512&&s<628){
        const p0=rib(0,side,y-.193)
        const q0=rib(16,-side,arch(s+16)-.193)
        b.bar(p0,q0,.237,steel,93)
        b.bar(rib(0,side,y-.856),rib(0,-side,y-.856),.206,trim,93)
        if(side===1)b.bar(v,rib(0,-1,y),.462,vermilion,93)
        b.bar(rib(0,side,y-2.97),rib(0,side,y,-2.63),.21,vermilion,93)
      }
    }
    if(s===496||s===644){
      b.box(at(0,4.33,-21.52),2.23,41.072,2.87,0x8d9394,k,114,4.8)
      b.box(at(0,4.33,-2.18),4.36,2.17,3.58,0xa1a59e,k,114,3.42)
    }
  }
  if(s===a||s===end-2){
    for(const u of [.411,.49])b.bar(p(u,-4.931,.005),p(u,4.931,.005),.037,0x514f4d)
  }
}

const spring=2.51,rx=5.994,ry=4.339
const liner=26
export function vault(t:number){return [rx*cos(t),spring+ry*sin(t)] as const}

function portal(b:Batch,course:Course,s:number,direction:1|-1){
  const yaw=course.at(s).heading+(direction===1?0:PI)
  const at=(x:number,y:number,z=0)=>point(course.at(s+direction*z,x*direction),y)
  for(let j=0;j<liner;j++){
    const lo=j/liner*PI,hi=(j+1)/liner*PI
    const [x,y]=vault(lo),[u,v]=vault(hi)
    const a=(rx+.771)*cos(lo),c=spring+(ry+.767)*sin(lo)
    const p=(rx+.771)*cos(hi),q=spring+(ry+.767)*sin(hi)
    b.face(at(x,y,-.24),at(u,v,-.24),at(p,q,-.24),at(a,c,-.24),0xccc7b9,115,.58,.51)
    b.face(at(x,y,-.24),at(u,v,-.24),at(u,v,1),at(x,y,1),0xb6b0a1,114,.42,.63)
    b.face(at(a,c,-.24),at(p,q,-.24),at(p,q,.18),at(a,c,.18),0x95938c,114,.41,.24)
    b.face(at(a,c,.07),at(p,q,.07),at(p,10.144,.07),at(a,10.144,.07),0xd8d3c4,100,1,1,1,
      [a/3.48,-c/3.48,p/3.48,-q/3.48,p/3.48,-10.144/3.48,a/3.48,-10.144/3.48])
    if(j%2===0)b.bar(at(x,y,-.257),at(a,c,-.257),.028,0x747067)
  }
  for(const side of [-1,1]){
    const x=side*6.38
    b.box(at(x,1.09,.16),.769,2.85,.762,0xcaccbe,yaw,115,2.648)
    b.box(at(side*9.742,4.792,1.557),5.984,10.734,3.012,0xe3ded3,yaw,100,3.48)
    b.box(at(side*11.73,4.88,.126),.804,10.4,.847,0xbebdb2,yaw,114)
    b.box(at(side*11.73,10.21,.126),1.01,.418,1.02,0x85887e,yaw,114)
    // The walls return into the cut, closing the ends of the terrain
    // aperture on both sides of the arch.
    b.face(at(side*12.32,-.64),at(side*19.34,-.64,-16),at(side*19.34,.67,-16),
      at(side*12.32,10.01),0xa8aaa6,100,4.3,3.17)
    b.bar(at(side*12.32,10.01),at(side*19.34,.67,-16),.27,0x94988f,115)
    b.face(at(side*6.78,10.05),at(side*6.78,10.05,21),at(side*6.78,1,21),
      at(side*6.78,1),0x726e65,115,4.,2.)
    const light=at(side*7.76,5.404,-.422)
    b.box(light,.8,.265,.55,iron,yaw)
    b.box(at(side*7.76,5.49,-.747),.65,.115,.207,0xffe9b3,yaw,92)
    b.lamp(at(side*7.76,5.49,-.91),0xffc672,.963,.29)
    b.tube(at(side*7.76,.26,-.33),at(side*7.76,5.431,-.33),.041,0x494840)
    panel(b,at(side*6.365,1.055,-.303),yaw,.45,1.66,142)
  }
  b.box(at(0,10.14,1.4),25.85,.335,3.23,0xaaa89f,yaw,114)
  b.box(at(0,9.959,-.031),25.37,.138,.392,0x63645e,yaw)
  b.face(at(-12.43,10.16,.98),at(12.43,10.16,.98),at(12.43,10.16,21),
    at(-12.43,10.16,21),0x676952,51,6.42,6.3)
  panel(b,at(0,8.78,-.183),yaw,4.68,1.553,125,0x303539,.36)
  panel(b,at(-8.32,3.34,-.138),yaw,1.534,1.534,127)
}

function bore(b:Batch,course:Course,s:number){
  const a=tunnel[0]-2,z=tunnel[1]+2
  const at=(i:number,x:number,y:number)=>point(course.at(s+i,x),y)
  const k=course.at(s).heading
  if(s===a)portal(b,course,a,1)
  if(s===z-2)portal(b,course,z,-1)
  const lo=s-a
  const skin=(x:number,y:number,u:number,v:number,id:number,h:number,H:number)=>{
    b.face(at(0,x,y),at(2,x,y),at(2,u,v),at(0,u,v),0xffffff,id,1,1,1,[lo,h,lo+2,h,lo+2,H,lo,H])
  }
  for(let i=0;i<liner;i++){
    const [x,y]=vault(i*PI/liner),[u,v]=vault((i+1)*PI/liner)
    skin(x,y,u,v,90,i*.632,(i+1)*.632)
  }
  for(const side of [-1,1]){
    const p=(i:number,x:number,y:number)=>at(i,x*side,y)
    skin(side*rx,-.133,side*rx,spring,91,-.133,spring)
    skin(side*4.993,-.117,side*4.993,.194,91,-.117,.194)
    skin(side*4.993,.194,side*rx,.194,93,-1.,0.)
    for(const h of [1.99,2.06,2.135,2.311,3.36]){
      const x=h>3.?5.77:5.927
      b.bar(p(0,x,h),p(2,x,h),h===2.311?.115:.049,0x414444,93)
    }
    b.bar(p(0,4.999,.221),p(2,4.999,.221),.053,0xd2c477,94)
    if(lo%4===0){
      b.box(p(0,5.804,2.169),.172,.599,.061,0x6a6662,k,93)
      b.box(p(0,5.834,.685),.042,.14,.271,0xc9b283,k,94)
      b.lamp(p(0,5.709,.685),0xffca7a,.312,.192)
    }
    if(lo%8===0||((lo<24||lo>280)&&lo%4===0)){
      const x=4.596
      b.box(p(0,x,5.04),.561,.285,1.826,0x413f3d,k,93)
      b.box(p(0,x,4.893),.488,.058,1.68,0xffdfab,k,92)
      b.lamp(p(.26,x,4.841),0xffd592,1.613,.352)
      for(const dz of [-.56,.56])b.bar(p(dz,x,5.12),p(dz,x,5.427),.068,0x4e4d47,93)
    }
    if((lo+side*12)%80===0){
      b.box(p(0,5.776,1.154),.286,1.853,1.37,0xb62d25,k,93)
      panel(b,p(0,5.615,1.231),k+side*PI*.5,.87,1.136,146)
      b.box(p(0,5.562,2.033),.152,.129,.232,0xff2213,k,92)
    }
  }
}
export function roadside(b:Batch,course:Course,s:number){
  if(s>=tunnel[0]-2&&s<tunnel[1]+2){bore(b,course,s);return true}
  if(s>=rollingBridge[0]-1&&s<rollingBridge[1]){bridge(b,course,s);return true}
  for(let i=0;i<sights.length;i++){
    const place=sights[i]
    if(along(s,place.s)!==-88)continue
    const side=place.side,x=side*(roadEdge(s,side)+1.53)
    const k=course.at(s,x)
    const angle=k.heading+side*.31
    for(const q of [-.975,.975]){
      const p=course.at(s+q*side*.31,x+q)
      b.tube(point(p,-1.96),point(p,3.121),.054,0xaeb0ad)
    }
    panel(b,point(k,2.649),angle,3.087,1.389,116+i,0x74857b,.095)
  }
  return false
}
export {verge}

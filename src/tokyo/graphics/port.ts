import {Batch,type Point} from './batch'
import {random,type Course} from '../course'
import {seaLevel} from './landmarks'

const quay=seaLevel+3.5
const slate=0x596371,silver=0xbfc4c5,chalk=0xd9d7d2,orange=0xc64d30
const shades=[0x708da3,0xbeb59e,0x9dabb0,0xf6e7d4,0xacc3cb,0xe7e3df,0x798d95,0xe7dbca]
const boxes=[0x964333,0x46667b,0xa75030,0x347472,0x3a596b,0xbdae8e,0xb8bbb8,0x25405e]
const {cos,sin,PI}=Math
type Building={x:number;z:number;w:number;d:number;h:number;kind:number;roof:number;angle:number}

function building(b:Batch,p:Building){
  const {x,z,w,d,h,angle:t,kind,roof}=p
  const c=cos(t),s=sin(t),color=shades[kind]
  const at=(u:number,y:number,v:number):Point=>[x+u*c-v*s,quay+y,z+u*s+v*c]
  const block=(y:number,width:number,depth:number,tall:number,col:number,texture=14,du=0,dv=0)=>
    b.box(at(du,y+tall*.5,dv),width,tall,depth,col,t,texture,texture<8?25:6)
  const shell=(y:number,a:number,f:number,h:number,k:number)=>{
    // Clip the corners of tall glass buildings. Continuous floor lines stay
    // level across the corners, even on the narrower mechanical storeys.
    const cut=Math.min(3.43,.162*Math.min(a,f))
    const hw=a*.5,hd=f*.5
    const outline=[[-hw+cut,hd],[hw-cut,hd],[hw,hd-cut],[hw,-hd+cut],[hw-cut,-hd],[-hw+cut,-hd],[-hw,-hd+cut],[-hw,hd-cut]]
    for(let i=0;i<8;i++){
      const [u,v]=outline[i],[a,f]=outline[(i+1)%8]
      b.face(at(u,y,v),at(a,y,f),at(a,y+h,f),at(u,y+h,v),color,k,
        Math.max(.13,Math.hypot(u-a,v-f)/25),h/25,i%2?.84:1.18)
    }
    b.face(at(-hw+cut,y+h,hd),at(hw-cut,y+h,hd),at(hw-cut,y+h,-hd),at(-hw+cut,y+h,-hd),slate,10)
    for(const side of [-1,1])b.face(at(hw*side,y+h,-hd+cut),at(hw*side,y+h,hd-cut),
      at((hw-cut)*side,y+h,hd),at((hw-cut)*side,y+h,-hd),slate,10)
  }
  block(-1,w+4,d+4,4.8,slate,8)
  const foot=Math.min(7,h*.139)
  block(3.8,w+.46,d+.46,foot,0xa3a4a5,11)
  if(kind%2===0&&h>56){
    shell(foot+3.8,w,d,h-foot-3.8,kind)
    if(roof===1)shell(h,w*.764,d*.72,h*.124,kind)
    if(roof===2)shell(h,w*.516,d*.6,h*.18,kind)
    for(const a of [-1,1])for(const c of [-1,1]){
      const p=at(a*(w*.5-3.75),h*.5,c*d*.5)
      b.box(p,.82,h+.92,.94,0xbeb9ab,t)
    }
  }else{
    block(foot+3.8,w,d,h-foot-3.8,color,kind)
    block(h-1.08,w+.47,d+.47,1.37,0xb2b6b9,11)
    const count=kind>=5?Math.floor(h/4):0
    for(let i=2;i<count;i++)block(i*4,w+.98,d+.98,.36,0xc7c1b1)
    if(roof===2){
      const m=Math.min(w,d)*.168
      for(const side of [-1,1])block(1,m,d*1.047,h+1,0xc3c9c7,10,side*(w-m)*.5)
    }
  }
  const top=h*(kind%2===0&&h>56?roof===1?1.124:roof===2?1.18:1:1)
  block(top,w*.43,d*.54,2.3+roof*.56,slate,11)
  block(top+2.3+roof*.56,w*.397,d*.46,.27,0xd8d7ca)
  if(top>64&&kind%3!==1){
    const a=top+4.18
    b.bar(at(0,a-2,0),at(0,a+4+roof*2.55,0),.348,silver)
    b.bar(at(0,a+2.7,0),at(0,a+5.6+roof*2.55,0),.188,slate)
    b.lamp(at(0,a+5.64+roof*2.55,0),0xff4837,-4,1)
  }
}

function quayWall(b:Batch,side:number,edge:number,z:number,length:number){
  const depth=548,loc=(x:number,y:number,v:number):Point=>[edge+side*x,quay+y,z+v]
  b.box(loc(depth*.5,-4,0),depth,7.99,length,0x696c6d,0,9,13)
  b.box(loc(.25,.14,0),.76,.36,length,0xb0afa7)
  for(let i=0;i<length/21;i++){
    const u=-length*.5+i*21+8
    b.box(loc(-.13,-1.36,u),.67,3.27,1.29,0x333741)
    b.box(loc(.25,.42,u),.61,.65,.82,i%2?0xeac477:0x454553)
  }
}

function cranes(b:Batch,side:number,edge:number,z:number,size:number){
  const at=(x:number,y:number,u:number):Point=>[edge+side*x*size,quay+size*y,z+u*size]
  const orange=0xc8492d
  for(const z0 of [-6,6]){
    for(const i of [0,1]){
      const x=4+i*20
      b.box(at(x,1,z0),4*size,2*size,3.62*size,slate)
      b.bar(at(x,1,z0),at(9+i*8,21,z0),1.45*size,orange)
      b.bar(at(x,3,z0),at(x,3,-z0),.88*size,orange)
      b.bar(at(13+i*8,21,z0),at(13+i*8,21,-z0),.84*size,slate)
    }
    b.bar(at(-32,22,z0),at(33,22,z0),1.53*size,orange)
    b.bar(at(8,22,z0),at(9,38,z0),1.45*size,orange)
    b.bar(at(9,38,z0),at(20,22,z0),1.31*size,chalk)
    b.bar(at(9,38,z0),at(9,38,0),.87*size,orange)
    for(const x of [-31,-23,-12,28,33]){
      b.bar(at(9,38,z0),at(x,22,z0),.194*size,slate)
    }
    for(let x=-31;x<32;x+=4){
      b.bar(at(x,22,z0),at(x,23.94,z0),.27*size,chalk)
      b.bar(at(x,23.94,z0),at(x+4,23.94,z0),.211*size,orange)
      b.bar(at(x,23.94,z0),at(x+4,22,z0),.191*size,orange)
    }
  }
  b.box(at(17,20,0),26*size,2.29*size,14*size,orange)
  b.box(at(22,24,0),8*size,4*size,9*size,chalk,0,10)
  b.box(at(-18,21,0),3.86*size,3*size,13*size,0xe4e3da)
  for(const s of [-1,1])b.bar(at(-18,20,s*4),at(-18,14,s*4),.133*size,slate)
  b.box(at(-18,13.72,0),2.4*size,1.08*size,9*size,0xdcb32e)
}

function docks(b:Batch,edge:number,z:number,side:number,rand:()=>number){
  for(let i=0;i<3;i++)cranes(b,side,edge,z-126+i*99,.87+i*.17)
  for(let i=0;i<7;i++){
    const d=z-146+i*49
    const height=6+6*rand()
    const x=edge+side*(106+rand()*17)
    b.box([x,quay+height*.5,d],68,height,41,0x9cabb2,0,15,11)
    b.box([x,quay+height,d],69,.8,42,0xd2d1ce)
    b.box([x,quay+height-.99,d],69,1.17,42,0x275477)
    for(let j=0;j<5;j++){
      for(let k=0;k<3;k++){
        const m=1+Math.floor(rand()*4)
        for(let n=0;n<m;n++){
          const col=boxes[Math.floor(rand()*boxes.length)]
          b.box([edge+side*(34+j*4.9),quay+1.5+n*3.17,d+(k-1)*13],4.47,3.06,12.78,col,0,15,9)
        }
      }
    }
  }
}

// Waterfront districts sit on continuous reclaimed land. A turn can reveal
// the next skyline well before the corresponding roadway section streams in.
const districts=[
  [1,148,250,630,1],[-1,-314,79,820,2],[-1,-229,-739,792,3],[1,261,-492,820,4],
  [1,329,-1183,550,0],[-1,-168,-1476,673,0],[1,381,-1852,750,6],
  [-1,-329,-2196,744,5],[1,243,-2535,560,3],[-1,-187,-2921,697,0],
  [1,344,-3225,754,2],[-1,-243,-3620,610,1],[1,179,-3920,580,4]
]
export function portBlocks(course:Course){
  const batches:Batch[]=[]
  const corridor=Array.from({length:225},(_,i)=>course.at(i*20-350))
  for(const [side,start,z,length,type] of districts){
    const b=new Batch(),rand=random(type*317+z+286455)
    quayWall(b,side,start,z,length)
    if(type===0)docks(b,start,z,side,rand)
    for(let i=0;i<3;i++){
      if(type===0&&i===0)continue
      const stride=i===0?54:i===1?73:105
      const count=Math.floor(length/stride)
      for(let j=0;j<count;j++){
        const x=start+side*(40+i*96+rand()*36)
        const depth=z+(j-(count-1)*.5)*stride+rand()*8
        const w=19+rand()*21+i*5,d=21+rand()*15+i*3
        if(corridor.some(p=>Math.abs(x-p.x)<53&&Math.abs(depth-p.z)<61))continue
        if(start===148&&depth>72&&depth<329&&i===0)continue
        const scale=type===0?.414:type===1?.83:type===4?.56:1.05
        const h=(21+rand()**1.5*72+i*28)*scale
        building(b,{x,z:depth,w,d,h:Math.max(18,h),angle:(rand()-.5)*.715,
          kind:Math.floor(rand()*8),roof:Math.floor(rand()*3)})
      }
    }
    batches.push(b)
  }
  return batches
}

export const wheelCentre:Point=[173,quay+65,224]
export function wheelBase(b:Batch){
  const [x,y,z]=wheelCentre
  const at=(u:number,h:number,d:number):Point=>[x+u*.8+d*.6,y+h,z+d*.8-u*.6]
  for(const s of [-1,1]){
    b.tube(at(0,0,s*4.8),at(-21,-65,s*9),2.19,chalk,8,3.1)
    b.tube(at(0,0,s*4.8),at(21,-65,s*9),2.19,chalk,8,3.1)
    b.bar(at(10,-32,s*7),at(-10,-32,s*7),1.39,chalk)
  }
  b.tube(at(0,0,-7),at(0,0,7),4.1,slate,12)
  b.box([x,quay+3,z],38,6.7,26,silver,-.644,10)
  b.box([x,quay+6.1,z],41,2,27,slate,-.644)
}
export function wheel(b:Batch){
  const n=56
  const p=(i:number,r:number,z:number):Point=>[r*cos(2*PI*i/n),r*sin(2*PI*i/n),z]
  b.tube([0,0,-7.5],[0,0,7.5],3.67,orange,16)
  for(let i=0;i<n;i++){
    for(const sign of [-1,1]){
      const z=sign*1.87
      for(const r of [53,55.9])b.bar(p(i,r,z),p(i+1,r,z),.442,chalk)
      b.bar(p(i,53,z),p(i+1,55.9,z),.278,silver)
      b.bar(p(i,53,z),p(i,55.9,z),.28,chalk)
      b.bar(p(i,53,z),p(i+sign*4,3,sign*6),.148,silver)
      b.bar(p(i,55.9,z),p(i,55.9,0),.33,slate)
    }
    // Glazed spherical gondolas are symmetric around the axle.
    const [x,y]=p(i,56.65,0),col=[0xbd3c28,0xd08f34,0x486b7c,0x98adae][Math.floor(i/7)%4]
    b.tube([x,y,-1.3],[x,y,1.3],1.57,col,10)
    b.tube([x,y,-1.34],[x,y,1.34],1.25,0x2e3d48,10)
  }
}

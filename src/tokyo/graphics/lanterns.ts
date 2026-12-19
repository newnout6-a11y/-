import type { Course } from '../course'
import { Batch, point, type Point } from './batch'

// Short clusters mark the pass, the tea house approach and the lake.
// Use the same span mesh as the timber rail, including its shadow pass.
export const lanternRows=[4,26,48,2124,2146,2168,2982,3004,3026,4144,4166,4188]
const iron=0x332c2a
const profile=[.61,.9,1,1,.9,.61]
const lift=[0,.108,.264,.736,.892,1]

function chochin(b:Batch,[x,y,z]:Point,r:number,h:number,angle:number,ink:number){
  const bottom=y-h-.156
  const at=(dy:number):Point=>[x,bottom+dy,z]
  b.bar(at(h),at(h+.16),.02,iron)
  b.tube(at(-.043),at(.01),r*.678,iron,10)
  b.tube(at(h-.012),at(h+.049),r*.678,iron,10)
  const ring=(i:number,j:number):Point=>{
    const a=angle+Math.PI*i/6
    return [x+Math.cos(a)*r*profile[j],bottom+lift[j]*h,z+Math.sin(a)*r*profile[j]]
  }
  for(let i=0;i<12;i++){
    const u=i/12,v=(i+1)/12
    for(let j=1;j<lift.length;j++){
      const lo=lift[j-1],hi=lift[j]
      b.face(ring(i,j-1),ring(i,j),ring(i+1,j),ring(i+1,j-1),ink,156,1,1,1,[u,lo,u,hi,v,hi,v,lo])
    }
    // Seal the underside so the sky cannot shine through from below.
    b.face(at(-.042),ring(i,0),ring(i+1,0),at(-.042),iron)
  }
}

export function lanterns(b:Batch,course:Course,s:number){
  const row=lanternRows.indexOf(s)
  if(row<0)return
  const height=6.74+(row%3)*.17
  const count=s<42?9:7
  const left=-course.edge(s,-1)-.64,right=course.edge(s,1)+.64
  const frame=course.at(s)
  const at=(x:number,y:number,z=0):Point=>point(course.at(s+z,x),y)
  for(const side of [-1,1]){
    const x=side<0?left:right
    b.tube(at(x,-1.74),at(x,height+.32),.142,0x79604b,9,114,.092)
    b.box(at(x,.12),.357,.61,.357,0x81786c,frame.heading,107)
    b.box(at(x,height-.122),.83,.094,.127,0x583f32,frame.heading,114)
    b.bar(at(x,height-.79),at(x-side*.357,height-.157),.068,iron)
    b.tube(at(x,height-.06),at(x,height+.08),.113,iron,9)
    b.tube(at(x,height+.31),at(x,height+.36),.117,iron,9,.041)
  }
  const cable=(t:number)=>at(left+t*(right-left),height-.764*4*t*(1-t))
  const dye=[0xd92919,0x245391,0xb82017][row%3]
  const step=(right-left)/(count+1)
  const size=Math.min(1.12,step*.723)
  for(let k=1;k<=count+1;k++){
    const t=k/(count+1)
    const p=cable(t)
    b.bar(cable(t-1/(count+1)),p,.03,iron)
    if(k<=count)chochin(b,p,.242*size,.773*size,.19*Math.sin(k*4.7)+frame.heading,dye)
  }
}

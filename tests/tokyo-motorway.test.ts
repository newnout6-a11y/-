import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Mesh,Triangle,Vector3} from 'three'
import {Course,type Frame} from '../src/tokyo/course'
import {Batch,type Materials} from '../src/tokyo/graphics/batch'
import {gantry,motorway,panorama} from '../src/tokyo/graphics/metropolis'

// Project each triangle that could cross the road into short swept clearance
// boxes. Looking at the vertices alone misses the side wall of a large office.
function corridor(track:Course){
  const width=track.spec.half-.25
  const prism=new Box3(new Vector3(-width,.14,-2.12),new Vector3(width,4.28,2.12))
  const nodes:Array<Frame&{s:number;c:number;l:number}>=[]
  for(let s=-8;s<=track.spec.length+8;s+=4){
    const p=track.at(s)
    nodes.push({...p,s,c:Math.cos(p.heading),l:Math.sin(p.heading)})
  }
  const triangle=new Triangle(),local=new Triangle(),bounds=new Box3()
  const errors=new Map<string,string>()
  const a=[triangle.a,triangle.b,triangle.c],b=[local.a,local.b,local.c]
  return {errors,measure(batch:Batch,section:string){
    const mesh=batch.make({} as Materials).children[0] as Mesh
    const {index,attributes:{position,tint}}=mesh.geometry
    for(let i=0;i<index!.count;i+=3){
      for(let j=0;j<3;j++)a[j].fromBufferAttribute(position,index!.getX(i+j))
      bounds.setFromPoints(a)
      const {min,max}=bounds
      if(min.y>14||max.y< -9)continue
      let lo=0,hi=nodes.length
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(nodes[mid].z>max.z+10)lo=mid+1
        else hi=mid
      }
      for(let k=lo;k<nodes.length&&nodes[k].z>=min.z-10;k++){
        const p=nodes[k]
        if(p.y+4.36<min.y||max.y<p.y||p.x+10<min.x||p.x-10>max.x)continue
        for(let j=0;j<3;j++){
          const x=a[j].x-p.x,z=a[j].z-p.z,back=z*p.c-x*p.l
          b[j].set(x*p.c+z*p.l,a[j].y-p.y+back*p.pitch,back)
        }
        if(!prism.intersectsTriangle(local))continue
        const tag=tint.getW(index!.getX(i))
        const key=section+' at '+p.s+' m, material '+tag
        errors.set(key,a.map(v=>v.toArray().map(n=>n.toFixed(1)).join(',')).join(' / '))
      }
    }
    mesh.geometry.dispose()
  }}
}

for(const id of ['night','bay'] as const)test(id+' scenery clears every driving lane and the high camera',()=>{
  const road=new Course(id),{measure,errors}=corridor(road)
  const fixed=new Batch()
  gantry(fixed,road,road.spec.length,true)
  if(id==='night')panorama(fixed,road)
  measure(fixed,'overview')
  for(let s=-300;s<road.spec.length+500;s+=100){
    const span=new Batch()
    motorway(span,road,s)
    measure(span,String(s))
  }
  assert.equal(errors.size,0,JSON.stringify([...errors].slice(0,12)))
})

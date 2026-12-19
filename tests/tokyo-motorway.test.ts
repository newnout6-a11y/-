import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Mesh,Triangle,Vector3} from 'three'
import {Course,type Frame} from '../src/tokyo/course'
import {Batch,type Materials} from '../src/tokyo/graphics/batch'
import {gantry,motorway,panorama} from '../src/tokyo/graphics/metropolis'
import {suspension,firstTower,secondTower,anchorage,landing,cableHeight,seaLevel} from '../src/tokyo/graphics/landmarks'
import {portBlocks,wheelBase} from '../src/tokyo/graphics/port'
import {rail,Line} from '../src/tokyo/graphics/railway'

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
  const floor=Math.min(...nodes.map(p=>p.y))
  const ceiling=Math.max(...nodes.map(p=>p.y))+4.5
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
      if(min.y>ceiling||max.y<floor)continue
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
  else {
    suspension(fixed,road)
    wheelBase(fixed)
    for(const district of portBlocks(road))measure(district,'waterfront')
  }
  measure(fixed,'overview')
  for(let s=-300;s<road.pavementEnd;s+=100){
    const span=new Batch()
    motorway(span,road,s)
    measure(span,String(s))
  }
  assert.equal(errors.size,0,JSON.stringify([...errors].slice(0,12)))
})

test('the suspension span clears the bridge deck and its anchorages touch down off the lanes',()=>{
  const bay=new Course('bay')
  assert.equal(secondTower-firstTower,570)
  assert.equal(landing-anchorage,798)
  assert.ok(Math.abs(cableHeight(firstTower)-seaLevel-124)<1)
  for(let s=anchorage;s<=landing;s++){
    assert.equal(bay.at(s).heading,0)
    assert.ok(cableHeight(s)>bay.at(s).y+1)
  }
  for(let s=0;s<=bay.extent;s++){
    assert.ok(Math.abs(bay.at(s).pitch)<.055)
    assert.ok(Math.abs(bay.at(s).bend)<.009)
  }
})

test('each carriage travels along its own constant-length track through the Shuto bends',()=>{
  const road=new Course('night'),line=new Line(road)
  for(let s=-150;s<road.extent+270;s+=1.5){
    const distance=line.distance(s)
    const mid=line.at(distance),a=line.at(distance-9.165),b=line.at(distance+9.165)
    assert.ok(Math.abs(mid.x-rail(road,s).x)<.0001)
    const length=Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y)
    assert.ok(length>18.27&&length<18.35,s+' m, length '+length)
    const p=road.at(s)
    assert.ok(Math.hypot(mid.x-p.x,mid.z-p.z)>15)
  }
})

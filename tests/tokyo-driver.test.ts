import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Mesh,MeshBasicMaterial,Vector3,type BufferGeometry} from 'three'
import {Driver,seats} from '../src/tokyo/graphics/driver'
import {still} from '../src/tokyo/vehicle'
import {fleet,type CarId} from '../src/tokyo/cars'

const material=new MeshBasicMaterial()
const roofs:Record<CarId,number>={r34:1.36,bmw:1.304,mustang:1.374,supra:1.27,lada:1.48,italia:1.235}
const near=(a:Vector3,b:Vector3)=>assert.ok(a.distanceTo(b)<.0001,a.toArray()+' vs '+b.toArray())

test('both hands follow the actual tilted rim and both sleeves stay connected through full lock',()=>{
  for(const id of fleet){
    const driver=new Driver(id,material)
    const {rim,hub,back,reach,head,tilt}=seats[id]
    const centre=new Vector3(0,hub-head,reach-back)
    const normal=new Vector3(0,Math.sin(tilt),Math.cos(tilt))
    for(const steer of [-.615,-.17,0,.17,.615]){
      driver.pose({...still,steer,roll:.03,pitch:-.04,heave:.01},-.2)
      for(const {upper,lower,grip,side} of driver.arms){
        const radius=grip.position.clone().sub(centre)
        assert.ok(Math.abs(radius.length()-rim)<.0001&&Math.abs(radius.dot(normal))<.0001)
        assert.equal(Math.sign(radius.x),side)
        if(steer)assert.equal(Math.sign(radius.y),-Math.sign(steer)*side)
        const end=(m:Mesh)=>m.localToWorld(new Vector3(0,1,0))
        near(end(upper),lower.getWorldPosition(new Vector3()))
        near(end(lower),grip.getWorldPosition(new Vector3()))
        assert.ok(upper.scale.y<.35&&lower.scale.y<.35,id+' sleeve length '+upper.scale.y)
      }
    }
  }
})

test('helmet fits the cabin on the steering side, looks through a slide and shares suspension travel',()=>{
  for(const id of fleet){
    const driver=new Driver(id,material)
    driver.pose(still,0)
    const centre=driver.head.getWorldPosition(new Vector3())
    assert.equal(Math.sign(centre.x),id==='supra'||id==='lada'?-1:1)
    assert.ok(new Box3().setFromObject(driver.head,true).max.y<roofs[id]-.025,id)
    for(const dir of [-1,1]){
      driver.pose({...still,heave:.067,steer:-dir*.17},dir*.43)
      const head=driver.head.getWorldPosition(new Vector3())
      near(head,centre.clone().add(new Vector3(0,.067,0)))
      assert.ok(driver.head.rotation.y*dir>.2)
    }
  }
})

test('only the small rigid joint transforms change between frames',()=>{
  const first=new Driver('r34',material)
  const other=new Driver('bmw',material)
  const shapes=(d:Driver)=>{
    const result:BufferGeometry[]=[]
    d.root.traverse(m=>{if(m instanceof Mesh)result.push(m.geometry)})
    return result
  }
  const a=shapes(first)
  first.pose({...still,steer:.49},.3)
  const b=shapes(other)
  assert.ok(a.length<=8&&a.every((g,i)=>g===b[i]))
  assert.ok(a.reduce((n,g)=>n+g.index!.count/3,0)<12000)
  for(const g of a){
    assert.ok(g.attributes.color.count===g.attributes.position.count)
    assert.ok(g.attributes.uv.count===g.attributes.position.count)
    assert.ok(g.attributes.position.array.every(Number.isFinite))
  }
})

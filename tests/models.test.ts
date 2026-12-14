import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {coupeModels,hatchRoof} from '../src/render/coupe'
import {rgb} from '../src/render/geometry'
import {commonUniforms} from '../src/render/atmosphere'
import {cars} from '../src/physics/cars'
import {seat} from '../src/render/camera'

function checkRearSight(root: T.Group) {
  root.updateWorldMatrix(true, true)
  const mirror = root.getObjectByName('Зеркало') as T.Mesh
  const shell = root.getObjectByName('Панель, кресла и стойки') as T.Mesh
  const ray = new T.Raycaster()
  for (const seatHeight of [0, 0.5, 1])
    for (const seatDepth of [0, 0.5, 1]) {
      const eye = root.localToWorld(seat({seatHeight, seatDepth}))
      // Sample the real reflective surface, including the upper centre where
      // a straight support used to obscure the car behind.
      for (const x of [-0.12, -0.06, -0.015, 0, 0.015, 0.06, 0.12])
        for (const y of [-0.032, 0, 0.019, 0.029, 0.035]) {
          const target = mirror.localToWorld(new T.Vector3(x, y, 0))
          ray.set(eye, target.sub(eye).normalize())
          const hit = ray.intersectObjects([mirror, shell], false)[0]
          assert.equal(hit?.object.name, 'Зеркало', JSON.stringify({seatHeight, seatDepth, x, y}))
        }
    }
}

test('hatch roof meets the tailgate and stays symmetric through the spoiler mount',()=>{
 let prev=hatchRoof(-1.06,0)
 for(let i=1;i<=320;i++){
    const z=-1.06+i*.01
    const point=hatchRoof(z,0)
    const left=hatchRoof(z,-1),right=hatchRoof(z,1)
    assert.ok(point.distanceTo(prev)<.025)
    assert.ok(Math.abs(left.x+right.x)<1e-7&&left.y===right.y&&left.y<point.y)
    prev=point
 }
 assert.ok(hatchRoof(.6,0).y>1.55&&hatchRoof(1.9,0).y<1.24)
})
test('both meshes share tyre dimensions with physics, retain real panes and independent finishes',()=>{
 const ctx={fillRect(){},strokeRect(){},arc(){},beginPath(){},fill(){},fillText(){},moveTo(){},lineTo(){},stroke(){},createLinearGradient(){return {addColorStop(){}}}}
 const prior=Object.getOwnPropertyDescriptor(globalThis,'document')
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>ctx})}})
 try{
  const models=coupeModels(commonUniforms(),new T.Texture(),new T.Texture())
  const coupe=models(0xf3f4f0,true,false,0,'volna')
  const hatch=models(0xff601f,true,false,1,'briz')
  for(const m of [coupe,hatch]){
    const spec=cars[m.type]
    assert.equal(m.wheels.length,4)
    assert.equal(m.wheels[2].position.z-m.wheels[0].position.z,spec.wheelbase)
    assert.equal(m.wheels[1].position.x-m.wheels[0].position.x,spec.track)
    assert.equal(m.wheels[0].position.y,spec.tyre)
    const tyres=m.wheels[0].getObjectByName('Шина') as T.Mesh
    tyres.geometry.computeBoundingBox()
    const radius=tyres.geometry.boundingBox!.max.y*m.wheels[0].scale.y
    assert.ok(Math.abs(radius-spec.tyre)<.01)
    assert.ok(m.inside&&m.glazing.material.transparent&&!m.glazing.material.depthWrite)
    checkRearSight(m.inside.root)
    assert.ok(m.root.getObjectByName('Светотехника')&&m.root.getObjectByName('Дворник'))
    m.body.geometry.computeBoundingBox()
    const size=m.body.geometry.boundingBox!.getSize(new T.Vector3())
    assert.ok(Math.abs(size.z-spec.length)<.26)
    assert.ok(Math.abs(size.x-spec.width)<.4)
    assert.ok(m.glazing.geometry.getAttribute('position').count>500)
  }
  assert.ok(hatch.body.geometry.boundingBox!.max.y>coupe.body.geometry.boundingBox!.max.y+.035)
  hatch.change({color:0x137589,finish:'satin',rim:'graphite'})
  assert.equal(hatch.material.uniforms.clearcoat.value,.58)
  assert.deepEqual(hatch.material.uniforms.lacquer.value,rgb(0x137589))
  assert.deepEqual(hatch.material.uniforms.wheelTint.value,rgb(0x454d57))
  assert.notDeepEqual(hatch.material.uniforms.lacquer.value,coupe.material.uniforms.lacquer.value)
 }finally{
   if(prior)Object.defineProperty(globalThis,'document',prior)
   else Reflect.deleteProperty(globalThis,'document')
 }
})

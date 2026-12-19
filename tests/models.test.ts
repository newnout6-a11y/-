import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { readFile } from 'node:fs/promises'
import { coupeModels, preloadCarModels } from '../src/render/coupe'
import { coachbuild } from '../src/render/coachwork/assets'
import {rgb} from '../src/render/geometry'
import {commonUniforms} from '../src/render/atmosphere'
import {cars} from '../src/physics/cars'
import {seat} from '../src/render/camera'

function checkRearSight(root: T.Group) {
  root.updateWorldMatrix(true, true)
  const mirror = root.getObjectByName('Rear-view mirror') as T.Mesh
  const shell = root.getObjectByName('Instrument panel') as T.Mesh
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
          assert.equal(hit?.object.name, 'Rear-view mirror', JSON.stringify({seatHeight, seatDepth, x, y}))
        }
    }
}

// This checks the geometry loaded by the browser rather than a separate
// mathematical approximation that can drift away from the actual GLB.
const preload = () => preloadCarModels(async url => Uint8Array.from(await readFile(url)).buffer)
test('hatch roof meets the tailgate and stays symmetric through the spoiler mount', async () => {
  await preload()
  const { chassis, windows } = coachbuild('briz', true)
  const section = (g: T.BufferGeometry, glass: boolean) => {
    const p = g.getAttribute('position'), style = g.getAttribute('style')
    const centres: T.Vector3[] = []
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) > 1e-5 || style.getX(i) !== (glass ? 2 : 0)) continue
      if (glass ? p.getY(i) < .76 : p.getY(i) < 1.4) continue
      const centre = new T.Vector3().fromBufferAttribute(p, i)
      const row: T.Vector3[] = []
      for (let j = 0; j < p.count; j++) {
        if (style.getX(j) !== style.getX(i) || Math.abs(p.getZ(j) - centre.z) > 1e-5) continue
        if (Math.abs(p.getY(j) - centre.y) < .095) row.push(new T.Vector3().fromBufferAttribute(p, j))
      }
      row.sort((a, b) => a.x - b.x)
      const left = row[0], right = row.at(-1)!
      assert.ok(left.x < -.60 && right.x > .60)
      assert.ok(Math.abs(left.x + right.x) < 1e-5 && Math.abs(left.y - right.y) < 1e-5)
      // Both roof rails sit below the crown. At the base of the glazing the
      // cambered bonnet and raised rear shoulders reverse this relationship.
      if (centre.y > 1.1) assert.ok(left.y < centre.y)
      centres.push(centre)
    }
    return centres.sort((a, b) => a.z - b.z)
  }
  const roof = section(chassis, false), glass = section(windows, true)
  const front = glass.filter(p => p.z < 0), rear = glass.filter(p => p.z > 0)
  assert.ok(roof.length >= 12 && rear.length >= 12 && front.length >= 12)
  assert.ok(front.at(-1)!.distanceTo(roof[0]) < .0001)
  assert.ok(roof.at(-1)!.distanceTo(rear[0]) < .0001)
  const stations = [...front, ...roof, ...rear]
  for (let i = 1; i < stations.length; i++) {
    const dz = stations[i].z - stations[i - 1].z
    const dy = Math.abs(stations[i].y - stations[i - 1].y)
    assert.ok(dz >= 0 && dz < .09 && dy <= 2.2 * dz + .0001)
  }
  assert.ok(roof.some(p => Math.abs(p.z - .6) < .05 && p.y > 1.55))
  assert.ok(rear.at(-1)!.z > 1.83 && rear.at(-1)!.y < 1.24)
})
test('both meshes share tyre dimensions with physics, retain real panes and independent finishes',async ()=>{
 await preload()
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
    const tyres=m.wheels[0].getObjectByName('Tyre') as T.Mesh
    tyres.geometry.computeBoundingBox()
    const radius=tyres.geometry.boundingBox!.max.y*m.wheels[0].scale.y
    assert.ok(Math.abs(radius-spec.tyre)<.01)
    assert.ok(m.inside&&m.glazing.material.transparent&&!m.glazing.material.depthWrite)
    checkRearSight(m.inside.root)
    assert.ok(m.root.getObjectByName('Lights')&&m.root.getObjectByName('Wiper'))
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

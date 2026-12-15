import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, access } from 'node:fs/promises'
import { Box3, Mesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

const dir = new URL('../src/tokyo/media/cars/', import.meta.url)
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const glbs = (await readdir(dir)).filter(name => name.endsWith('.glb'))
test('Six playable cars and eight civilian models ship', () => assert.equal(glbs.length, 14))

for (const name of glbs) {
  test(name + ' keeps independent, concentric wheels and surface channels after meshopt', async () => {
    const bytes = await readFile(new URL(name, dir))
    const {scene, asset} = await loader.parseAsync(Uint8Array.from(bytes).buffer,'')
    assert.match(String(asset.copyright), /CC BY 4.0/)
    scene.updateMatrixWorld()
    const car = scene.children[0] as Mesh
    assert.equal(car.isMesh,true)
    const {hubs,texture} = car.userData
    if (texture) await access(new URL(name.replace('.glb','.webp'), dir))
    const {position,color} = car.geometry.attributes
    const bounds = Array.from({length:5},()=>new Box3())
    const v = new Vector3()
    for(let i=0;i<position.count;i++) {
      const part = Math.round(color.getY(i)*255/32)
      assert.ok(part>=0 && part<=4 && color.getZ(i)>.1 && Math.round(color.getX(i)*255/8)<20)
      bounds[part].expandByPoint(v.fromBufferAttribute(position, i).applyMatrix4(car.matrixWorld))
    }
    const [front, rear, track, radius] = hubs
    for(let i=1;i<=4;i++) {
      const c = bounds[i].getCenter(new Vector3())
      const size = bounds[i].getSize(new Vector3())
      const tolerance = name==='r34.glb' ? .004 : .052
      const expected = new Vector3(i%2 ? -track : track, radius, i<=2?front:rear)
      assert.ok(c.distanceTo(expected)<tolerance, 'wheel '+i+' centre '+c.toArray()+' vs '+expected.toArray())
      assert.ok(Math.abs(size.y-radius*2)<.025 && Math.abs(size.z-radius*2)<.025 &&
        size.x>.15 && size.x<.4, 'wheel '+i+' size '+size.toArray())
    }
    assert.ok(bounds[0].max.y>1.1 && bounds[0].min.y>-.04)
    if (name==='r34.glb') {
      assert.ok(Math.abs(rear-front-2.665)<.004 && Math.abs(bounds[0].max.y-1.36)<.008)
      assert.ok(Math.abs(2*radius-(.4572+2*.245*.4))<.001)
    }
  })
}

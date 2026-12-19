import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Mesh} from 'three'
import {lap,lapLength,ribbon} from '../src/tokyo/hakone'
import {neighbours,passWindow} from '../src/tokyo/graphics/approach'
import {Batch,type Materials} from '../src/tokyo/graphics/batch'
import {sampleHeight} from '../src/tokyo/graphics/elevation'
import {makeStand,type Seed} from '../src/tokyo/graphics/stand'

test('both next windows are prepared in advance on every bend and across the start line',()=>{
  const n=lapLength/100
  for(let tile=0;tile<n;tile++){
    const now=passWindow(tile),ahead=neighbours(tile)
    assert.ok(now.size>=9&&now.size<=18)
    assert.equal(now,passWindow(tile-n))
    for(const p of ahead)assert.ok(p>=0&&p<lapLength&&p%100===0&&!now.has(p/100))
    for(const dir of [1,-1])for(const span of passWindow(tile+dir)){
      assert.ok(now.has(span)||ahead.includes(span*100))
    }
    for(let i=0;i<n;i++){
      if(now.has(i))continue
      for(let a=0;a<100;a+=10)for(let b=0;b<100;b+=10){
        const p=ribbon[lap(tile*100+a)],q=ribbon[lap(i*100+b)]
        assert.ok((p.x-q.x)**2+(p.z-q.z)**2>330**2)
      }
    }
  }
  assert.ok(passWindow(13).has(18))
  assert.ok(passWindow(18).has(13))
})

test('transferred geometry uses its original buffers and does not truncate dense tiles',()=>{
  for(const faces of [2,16385]){
    const b=new Batch()
    for(let i=0;i<faces;i++)b.face([i,0,0],[i,0,1],[i,1,1],[i,1,0],0xffffff,51)
    b.lamp([17,9,4],0xffffff,19)
    const packed=b.pack()
    const arrived=structuredClone(packed,{transfer:Object.values(packed).map(v=>v.buffer as ArrayBuffer)})
    assert.equal(packed.pos.byteLength,0)
    const group=Batch.mount(arrived,{} as Materials)
    const mesh=group.children[0] as Mesh
    assert.equal(mesh.geometry.attributes.position.array,arrived.pos)
    assert.equal(mesh.geometry.index!.array,arrived.indices)
    assert.equal(arrived.indices.at(-1),faces*4-1)
    assert.equal(arrived.indices.BYTES_PER_ELEMENT,faces>16384?4:2)
    assert.equal(group.children.length,2)
  }
})

test('the worker can sample the cloned hillside bilinearly, including at the bounds',()=>{
  const grid=structuredClone({x:-1,z:-1,step:2,size:2,heights:new Int16Array([-100,-200,0,500])})
  assert.equal(sampleHeight(grid,-99,-99),-2)
  assert.equal(sampleHeight(grid,0,0),1)
  assert.ok(Math.abs(sampleHeight(grid,100,100)-10)<.03)
})

test('a dense forest is split between whole trees, retaining every vertex and index',()=>{
  const vertices=new Float32Array(4200*10)
  const indices=new Uint16Array([0,1,4199])
  const library={models:[{vertices,indices}],specimens:[]}
  const trees:Seed[]=Array.from({length:118},(_,i)=>({
    p:[i,1,0],angle:0,h:10,species:0,color:0xffffff,light:1,sun:1
  }))
  const chunks=makeStand(library,trees,[],0)
  assert.ok(chunks.length>=10)
  let count=0
  for(const data of chunks){
    assert.ok(data.pos.length/3<=53000&&data.indices instanceof Uint16Array)
    for(let i=0;i<data.indices.length;i+=3){
      assert.equal(data.pos[3*data.indices[i]],count++)
      assert.equal(data.indices[i+2]-data.indices[i],4199)
    }
    assert.equal(data.indices.at(-1),data.pos.length/3-1)
  }
  assert.equal(count,trees.length)
  assert.equal(makeStand(library,trees,[],2)[0].indices.length,trees.length*6)
})

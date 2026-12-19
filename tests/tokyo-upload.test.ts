import {test} from 'node:test'
import assert from 'node:assert/strict'
import {BufferGeometry,Float32BufferAttribute,Uint8BufferAttribute} from 'three'
import {uploadMesh} from '../src/tokyo/graphics/mesh'

test('a forest span retains its vertex layout, offsets and winding in Unity',()=>{
  const mesh=new BufferGeometry()
  mesh.setAttribute('position',new Float32BufferAttribute([1,2,3,21,22,23,41,42,43],3))
  mesh.setAttribute('normal',new Float32BufferAttribute([4,5,6,24,25,26,44,45,46],3))
  mesh.setAttribute('uv',new Float32BufferAttribute([7,8,27,28,47,48],2))
  mesh.setAttribute('tint',new Float32BufferAttribute([9,10,11,84.125,29,30,31,85.375,49,50,51,83.25],4))
  mesh.setIndex([0,2,1])
  const vb=new Float32Array(40).fill(-1),ib=new Uint32Array(6).fill(9)
  uploadMesh(mesh,2,1,vb,ib,false)
  assert.deepEqual([...ib],[9,9,0,2,1,9])
  assert.deepEqual([...vb],[-1,1,2,3,4,5,6,7,8,9,10,11,84.125,21,22,23,24,25,26,27,28,29,30,31,85.375,
    41,42,43,44,45,46,47,48,49,50,51,83.25,-1,-1,-1])
})

test('normalised attributes, missing normals and unindexed geometry retain their fallback values',()=>{
  const mesh=new BufferGeometry()
  mesh.setAttribute('position',new Float32BufferAttribute([1,2,3],3))
  mesh.setAttribute('color',new Uint8BufferAttribute([255,0,255],3,true))
  const vb=new Float32Array(12),ib=new Uint32Array(1).fill(9)
  uploadMesh(mesh,0,0,vb,ib,false)
  assert.deepEqual([...vb],[1,2,3,0,1,0,0,0,1,0,1,0])
  assert.equal(ib[0],0)
})

test('dynamic point and strip updates never overwrite index memory on a repeat upload',()=>{
  const mesh=new BufferGeometry()
  mesh.setAttribute('position',new Float32BufferAttribute([11,12,13],3))
  mesh.setAttribute('effect',new Float32BufferAttribute([2,3,4,5],4))
  const heap=new Float32Array(64),ib=new Uint32Array(heap.buffer)
  uploadMesh(mesh,0,8,heap,ib,true)
  assert.deepEqual([...ib.slice(0,6)],[0,1,2,0,2,3])
  assert.deepEqual([...heap.slice(20,32)],[11,12,13,0,1,0,1,0,2,3,4,5])
  ib.fill(71,0,8)
  mesh.attributes.position.setX(0,91)
  uploadMesh(mesh,-1,8,heap,ib,true)
  assert.equal(heap[44],91)
  mesh.setIndex([0,0,0])
  uploadMesh(mesh,-1,8,heap,ib,false)
  assert.deepEqual([...ib.slice(0,8)],Array(8).fill(71))
})

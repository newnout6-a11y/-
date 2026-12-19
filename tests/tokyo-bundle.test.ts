import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {splitPhysics} from '../tools/tokyo/physics'

test('streamed collision binary is identical to the one shipped in the installed physics library',async()=>{
  const js=import.meta.resolve('@dimforge/rapier3d-compat')
  const source=await readFile(new URL(js),'utf8')
  const wasm=await readFile(new URL('./rapier_wasm3d_bg.wasm',js))
  const assets:Buffer[]=[]
  const wrapper=splitPhysics(source,data=>{assets.push(data);return 'import.meta.ROLLUP_FILE_URL_asset'})
  assert.equal(assets.length,1)
  assert.ok(assets[0].equals(wasm))
  assert.ok(wrapper&&wrapper.includes('module_or_path:import.meta.ROLLUP_FILE_URL_asset'))
  assert.ok(wrapper.length<source.length-wasm.length)
  assert.equal(splitPhysics(wrapper,()=>assert.fail('processed twice')),undefined)
})

test('an unknown wrapper or binary version stays intact without emitting a second asset',()=>{
  for(const s of ['unchanged','module_or_path:fetch(url)','codec.toByteArray("AGFzbQEAAAA=")',
    'module_or_path:codec.toByteArray("AGFzbQIAAAA=").buffer']){
    assert.equal(splitPhysics(s,()=>assert.fail('unexpected asset')),undefined)
  }
})

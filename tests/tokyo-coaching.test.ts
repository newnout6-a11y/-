import {test} from 'node:test'
import assert from 'node:assert/strict'
import {firstBend} from '../src/tokyo/coaching'
import {Course} from '../src/tokyo/course'
import {Drive,neutral} from '../src/tokyo/drive'

test('the first corner teaches the live inputs before they are due, then stops',()=>{
  for(const free of [false,true]){
    const d=new Drive(new Course('pass'),'r34',45,free)
    const input=neutral()
    const start=free?75:72
    assert.equal(firstBend(d,false,true),'')
    const hints=new Set<string>()
    for(let i=0;i<1450&&d.distance<190;i++){
      input.gas=1
      input.steer=+(d.distance>start&&d.distance<start+30)
      input.handbrake=d.distance>start+2&&d.distance<start+8
      d.tick(input)
      const text=firstBend(d,false,true)
      if(d.distance>67&&d.distance<start)assert.match(text,/пробел/)
      assert.doesNotMatch(firstBend(d,true,true),/W|D|пробел/)
      assert.doesNotMatch(firstBend(d,true,false),/Space/)
      hints.add(text)
    }
    assert.ok(hints.has('Отпусти D, держи W'))
    assert.equal(firstBend(d,false,true),'')
    d.dispose()
  }
})

test('a repeat lap, driving in the opposite direction and traffic mode never prompt for the first turn',()=>{
  for(const route of ['pass','night'] as const){
    const d=new Drive(new Course(route),'r34',45,route==='pass')
    d.distance=74;d.motion.forward=16;d.waiting=false
    d.odometer=500
    assert.equal(firstBend(d,false,true),'')
    d.odometer=74;d.yaw=Math.PI
    assert.equal(firstBend(d,false,true),'')
    d.yaw=0
    assert.equal(firstBend(d,false,true).length>0,route==='pass')
    d.dispose()
  }
})

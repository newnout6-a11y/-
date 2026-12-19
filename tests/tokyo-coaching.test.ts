import {test} from 'node:test'
import assert from 'node:assert/strict'
import {firstBend} from '../src/tokyo/coaching'
import {fleet} from '../src/tokyo/cars'
import {Course} from '../src/tokyo/course'
import {Drive,dt,neutral} from '../src/tokyo/drive'

test('the first corner teaches the live inputs before they are due, then stops',()=>{
  for(const free of [false,true]){
    const d=new Drive(new Course('pass'),'r34',45,free)
    const input=neutral()
    const start=75
    assert.equal(firstBend(d,false,true),'')
    const hints=new Set<string>()
    for(let i=0;i<1450&&d.distance<190;i++){
      input.gas=1
      input.steer=+(d.distance>start&&d.distance<start+30)
      input.handbrake=d.distance>start+2&&d.distance<start+8
      d.tick(input)
      const text=firstBend(d,false,true)
      if(d.distance>69&&d.distance<start)assert.match(text,/пробел/)
      assert.doesNotMatch(firstBend(d,true,true),/W|D|пробел/)
      assert.doesNotMatch(firstBend(d,true,false),/Space/)
      hints.add(text)
    }
    assert.ok(hints.has('Отпусти D, держи W'))
    assert.equal(firstBend(d,false,true),'')
    d.dispose()
  }
})

test('all six cars can follow the live prompts from the same grid with a human reaction delay',()=>{
  const road=new Course('pass')
  for(const id of fleet)for(const delay of [.25,.30,.35]){
    const entries:number[]=[]
    for(const free of [true,false]){
      const d=new Drive(road,id,45,free),input={...neutral(),gas:1}
      const label=id+' '+(free?'free':'timed')+' '+delay
      let steer=Infinity,release=Infinity
      for(let i=0;i<1500&&d.distance<178;i++){
        const cue=firstBend(d,false,false)
        if(!isFinite(steer)&&cue.includes('tap Space'))steer=i+Math.round(delay/dt)
        if(!isFinite(release)&&cue.includes('Release D'))release=i+Math.round(delay/dt)
        if(i===steer)entries.push(d.distance)
        input.steer=+(i>=steer&&i<release)
        input.handbrake=i>=steer+8&&i<steer+33
        d.tick(input)
        assert.ok(!d.atRail,label+' hit rail at '+d.distance)
      }
      assert.ok(isFinite(steer)&&isFinite(release)&&release>steer,label)
      assert.ok(d.distance>=178&&d.bestDrift>30&&Math.abs(d.slip)<.06,label)
      d.dispose()
    }
    assert.equal(entries[0],entries[1])
  }
})

test('an early turn or an outward slide changes the release cue, independent of body angle',()=>{
  const d=new Drive(new Course('pass'),'r34',45,true)
  d.waiting=false;d.distance=98;d.offset=0;d.speed=23;d.drift=13
  d.slip=.32;d.yaw=.32;d.motion.yaw=.32;d.motion.forward=22;d.motion.wheels[2].heat=1
  d.motion.right=-9
  assert.equal(firstBend(d,false,false),'')
  d.motion.right=-6
  assert.match(firstBend(d,false,false),/Release D/)
  d.motion.assisted=false
  assert.match(firstBend(d,false,false),/Countersteer left/)
  d.dispose()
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

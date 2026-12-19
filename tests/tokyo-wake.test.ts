import test from 'node:test'
import assert from 'node:assert/strict'
import {Course} from '../src/tokyo/course'
import {Drive,neutral} from '../src/tokyo/drive'
import {Wake,dust,flame,haze,spark} from '../src/tokyo/graphics/wake'

const road=new Course('pass')
const run=()=>new Drive(road,'r34',45,true)
function particles(w:Wake,type:number){
  let n=0
  for(let i=0;i<w.effect.length;i+=4){
    if(w.effect[i+1]&&w.effect[i+2]===type)n++
  }
  return n
}
function sample(w:Wake,t:number,d:Drive){
  w.update(t,d,d.course.at(d.distance,d.offset))
}
test('Smoke follows the two rear paths at 30, 60 and 144 Hz without depending on frame count',()=>{
  const counts:number[]=[]
  for(const fps of [30,60,144]){
    const d=run(),w=new Wake()
    d.speed=d.motion.forward=21
    d.motion.wheels[2].heat=d.motion.wheels[3].heat=1
    for(let i=0;i<=fps;i++){
      d.distance=21*i/fps
      sample(w,i/fps,d)
    }
    let left=0,right=0
    for(let i=0;i<w.position.length;i+=3)if(w.effect[i/3*4+1]){
      if(w.position[i]<1.81)left++
      else right++
      assert.ok(w.shape[i]>0)
    }
    assert.ok(left>38&&right>38)
    assert.equal(left+right,w.count)
    assert.equal(w.count,particles(w,haze))
    counts.push(w.count)
    for(const attr of [w.position,w.shape,w.effect])assert.ok(attr.every(Number.isFinite))
    d.motion.wheels[2].heat=d.motion.wheels[3].heat=0
    for(let i=fps+1;i<=fps*3;i++)sample(w,i/fps,d)
    assert.equal(w.count,0)
    d.dispose()
  }
  assert.ok(counts[0]>100&&Math.max(...counts)-Math.min(...counts)<=2)
})

test('Airborne tyres leave no wake, gravel emits dust only at the moving contact, X clears all particles',()=>{
  const d=run(),w=new Wake()
  d.moveTo(205,4.93)
  sample(w,0,d)
  d.motion.wheels[3].gravel=1
  sample(w,.05,d)
  assert.equal(w.count,0)
  d.speed=15;d.motion.support=0
  sample(w,.1,d)
  assert.equal(w.count,0)
  d.motion.support=1
  sample(w,.15,d)
  assert.ok(w.count>0)
  assert.equal(w.count,particles(w,dust))
  d.recover()
  sample(w,.17,d)
  assert.equal(w.count,0)
  assert.ok(w.effect.every(x=>x===0))
  d.dispose()
})

test('Metal impacts produce a single decaying shower, not a repeating burst on every frame',()=>{
  const d=run(),w=new Wake()
  sample(w,0,d)
  d.motion.strikeSide=-.94
  d.impact=.61
  sample(w,.02,d)
  const n=particles(w,spark)
  assert.ok(n>=20)
  d.impact=.54
  sample(w,.04,d)
  assert.equal(particles(w,spark),n)
  d.impact=0;d.boost=.94
  sample(w,.08,d)
  assert.ok(particles(w,flame)>0)
  d.boost=0
  for(let i=5;i<=40;i++)sample(w,i*.02,d)
  assert.equal(w.count,0)
  d.moveTo(5120,3.45)
  sample(w,.82,d)
  d.impact=.73
  sample(w,.84,d)
  assert.equal(particles(w,spark),0)
  d.dispose()
})

test('A real 120 Hz drift leaves a trail, the next car and a jump to the lake start clean',()=>{
  const d=run(),w=new Wake(),input=neutral()
  let visible=0
  for(let i=0;i<1800&&d.distance<150;i++){
    input.gas=1
    input.steer=d.distance>=75&&d.distance<105?1:0
    input.handbrake=d.distance>=77&&d.distance<83
    d.tick(input)
    if(i%2)continue
    sample(w,i/120,d)
    if(d.sliding&&particles(w,haze)>25)visible++
    assert.equal(particles(w,spark),0)
  }
  assert.ok(visible>55&&d.bestDrift>35)
  const other=new Drive(road,'bmw',45,true)
  sample(w,d.time,other)
  assert.equal(w.count,0)
  other.motion.wheels[2].heat=1
  sample(w,d.time+.05,other)
  assert.ok(w.count)
  other.moveTo(3060,7)
  sample(w,d.time+.1,other)
  assert.equal(w.count,0)
  d.dispose();other.dispose()
})

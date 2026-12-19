import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DrivingKeys} from '../src/tokyo/input'
import {LookAround} from '../src/tokyo/lens'

test('throttle, steering, brake, boost and view can all be pressed independently',()=>{
  const k=new DrivingKeys()
  for(const code of ['KeyW','KeyA','Space','ShiftLeft','KeyB'])assert.ok(k.press(code))
  assert.equal(k.steer,-1)
  assert.ok(k.down('gas')&&k.handbrake(false)&&k.down('boost')&&k.down('rear'))
  k.consumed()
  assert.ok(k.handbrake(false))
  k.release('Space')
  assert.ok(!k.handbrake(false)&&k.handbrake(true))
  k.clear()
  assert.equal(k.steer,0)
  assert.ok(!k.down('gas')&&!k.handbrake(true)&&!k.down('rear'))
})

test('last steering direction wins through overlaps, repeats and mixed sources',()=>{
  const k=new DrivingKeys()
  k.press('KeyA');k.press('KeyD')
  assert.equal(k.steer,1)
  assert.ok(!k.press('KeyA'))
  assert.equal(k.steer,1)
  k.press('pointer7','left')
  assert.equal(k.steer,-1)
  k.release('pointer7')
  assert.equal(k.steer,1)
  k.release('KeyD')
  assert.equal(k.steer,-1)
  k.release('KeyA')
  assert.equal(k.steer,0)
  k.press('ArrowUp');k.press('pointer1','gas')
  k.release('ArrowUp')
  assert.ok(k.down('gas'))
})

test('a steering tap between frames is applied once, unless another direction is held',()=>{
  const k=new DrivingKeys()
  k.press('KeyA');k.release('KeyA')
  assert.equal(k.steering(),-1)
  k.consumed()
  assert.equal(k.steering(),0)
  k.press('ArrowRight');k.press('pointer2','left');k.release('pointer2')
  assert.equal(k.steering(),1)
  k.clear()
  assert.equal(k.steering(),0)
})

test('brief taps survive a frame boundary but never persist across a pause',()=>{
  const k=new DrivingKeys()
  for(const code of ['Space','KeyJ','ShiftRight']){
    k.press(code);k.release(code)
    assert.ok(k.handbrake(true))
    assert.equal(k.handbrake(false),code!=='ShiftRight')
    k.consumed()
    assert.ok(!k.handbrake(true))
  }
  k.press('pointer5','slide');k.clear()
  assert.ok(!k.handbrake(false))
})

test('launch view frames the rear quarter while parked and releases as soon as the car rolls',()=>{
  const lens=new LookAround()
  lens.turn(-1,.32,1)
  lens.reset(.32)
  for(let i=0;i<60;i++)lens.update(1/60,.1,false)
  assert.ok(Math.abs(lens.yaw-.32)<.0001)
  assert.equal(lens.tilt,0)
  assert.equal(lens.zoom,0)
  lens.update(1/60,2,false)
  assert.ok(lens.yaw<.32&&lens.yaw>.27)
  for(let i=0;i<90;i++)lens.update(1/60,8,false)
  assert.equal(lens.yaw,0)
})

test('camera holds a parked composition and returns smoothly at speed, even past 360 degrees',()=>{
  const lens=new LookAround()
  lens.turn(Math.PI*6+1.7,-8,19)
  for(let i=0;i<200;i++)lens.update(.02,0,false)
  assert.ok(Math.abs(lens.yaw-1.7)<1e-4)
  assert.ok(lens.tilt>=-.22&&lens.zoom<=4.3&&lens.zoom>4)
  for(let i=0;i<120;i++)lens.update(.02,30,true)
  assert.ok(lens.yaw>1.6)
  for(let i=0;i<25;i++)lens.update(.02,30,false)
  assert.ok(lens.yaw>1.6)
  for(let i=0;i<120;i++)lens.update(.02,30,false)
  assert.equal(lens.yaw,0)
  assert.equal(lens.tilt,0)
  lens.reset()
  assert.equal(lens.zoom,0)
})

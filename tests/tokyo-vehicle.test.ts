import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fleet} from '../src/tokyo/cars'
import {Course,clamp} from '../src/tokyo/course'
import {Drive,dt,neutral,type Controls} from '../src/tokyo/drive'
import {angle,lapLength,ribbon} from '../src/tokyo/hakone'

const pass=new Course('pass')
const hill=ribbon.reduce((best,r,i)=>r.pitch>ribbon[best].pitch?i:best,0)
const descent=ribbon.reduce((best,r,i)=>r.pitch<ribbon[best].pitch?i:best,0)
const run=(d:Drive,t:number,input:Partial<Controls>={})=>{
  const u={...neutral(),...input}
  for(let i=0;i<Math.round(t/dt);i++)d.tick(u)
}

test('A parked car can steer and signal without ever starting the outing',()=>{
  const d=new Drive(pass,'r34',12,true)
  run(d,90,{nitro:true,gas:.009})
  assert.equal(d.time,0)
  assert.equal(d.waiting,true)
  assert.equal(d.odometer,0)
  run(d,.3,{steer:-1,signal:-1})
  assert.equal(d.pose.signal,-1)
  assert.ok(d.pose.steer<-.3)
  run(d,.25)
  assert.equal(d.pose.signal,0)
  run(d,.22)
  assert.equal(d.pose.signal,-1)
  run(d,4)
  assert.equal(d.pose.signal,0)
  assert.equal(d.distance,0)
  assert.equal(d.speed,0)
  assert.equal(d.odometer,0)
})

test('one continuous pedal press changes direction from the grid and while rolling in every event',()=>{
  for(const road of [pass,new Course('night'),new Course('bay')])for(const id of fleet){
    const d=new Drive(road,id,45)
    const label=road.id+' '+id
    run(d,.2,{brake:.1})
    assert.ok(d.waiting&&!d.pose.reversing,label+' pedal noise')
    run(d,1.6,{brake:1})
    assert.ok(!d.waiting&&d.pose.reversing&&d.distance< -2&&d.motion.forward< -4,label+' reverse start')
    run(d,.1,{gas:1})
    assert.ok(d.pose.reversing&&d.motion.forward<0,label+' must brake before forward')
    run(d,1.9,{gas:1})
    assert.ok(!d.pose.reversing&&d.motion.forward>5,label+' forward')
    run(d,.1,{brake:1})
    assert.ok(!d.pose.reversing&&d.motion.forward>0,label+' must brake before reverse')
    run(d,1.4,{brake:1})
    const from=d.distance
    run(d,.9,{brake:1})
    assert.ok(d.pose.reversing&&d.distance<from-2&&d.motion.forward< -4,label+' rolling reverse')
    run(d,2,{brake:1,handbrake:true})
    assert.equal(d.speed,0,label+' brake hold')
    d.dispose()
  }
})

test('timed drift shows the same whole metres for the HUD, the objective and the record',()=>{
  for(const value of [349.999,350,373.6]){
    const d=new Drive(pass,'r34')
    run(d,.41,{steer:1,gas:1})
    d.moveTo(pass.spec.length,0)
    d.drift=d.bestDrift=value
    assert.equal(d.driftMetres,Math.floor(value))
    assert.equal(d.objective,value>=350)
    run(d,dt,{gas:1})
    assert.ok(d.done?.completed)
    assert.equal(d.done!.objective,value>=350)
    assert.equal(d.done!.drift,Math.floor(value))
    assert.equal(d.done!.bestDrift,Math.floor(value))
    d.dispose()
  }
})

test('the time limit cuts off a last partial tick, including attempts in reverse',()=>{
  const d=new Drive(pass,'r34')
  run(d,.4,{steer:1,gas:1})
  d.moveTo(-13,0)
  d.drift=361
  d.time=pass.spec.duration-.002
  run(d,dt,{gas:1})
  assert.equal(d.done?.time,pass.spec.duration)
  assert.equal(d.done?.completed,false)
  assert.equal(d.done?.distance,0)
  assert.equal(d.done?.objective,false)
  d.dispose()
})

for(const id of fleet){
  test(id+' starts manually, coasts, stops and reverses intentionally on grades',()=>{
    const d=new Drive(pass,id,23,true)
    for(const s of [-100,hill,descent]){
      // Aim down the chord of the bend so the coast measurement does
      // not include energy lost to a guardrail strike on the descent.
      const at=pass.at(s),target=pass.at(s+37)
      d.moveTo(s,0,angle(Math.atan2(target.x-at.x,at.z-target.z)-at.heading))
      const crashes=d.crashes
      run(d,8)
      assert.equal(d.distance,s)
      if(s===hill){
        run(d,2,{gas:.04})
        assert.equal(d.distance,s,'uphill clutch take-up')
      }
      run(d,2.5,{gas:1})
      assert.ok(d.speed>9&&d.speed<21)
      const v=d.speed,energy=d.motion.kineticEnergy
      const gravity=-9.80665*pass.at(d.distance).pitch
      run(d,dt)
      assert.equal(d.motion!.load,0)
      // At lift-off the spinning wheels can still accelerate the body for
      // a few milliseconds. Total kinetic energy must fall immediately
      // after subtracting the work of gravity, then the car must coast.
      const specificWork=(d.motion.kineticEnergy-energy)/d.motion.mass
      assert.ok(specificWork/(v*dt)<gravity-.1)
      run(d,.1)
      assert.ok((d.speed-v)/(.1+dt)<gravity-.1)
      run(d,.89)
      assert.equal(d.crashes,crashes)
      assert.ok(d.speed>v*.79&&d.speed<v)
      const from=d.distance
      run(d,2.6,{brake:1,handbrake:true})
      assert.ok(d.distance-from>2&&d.distance-from<18)
      assert.equal(d.speed,0)
      const stoppedAt=d.distance
      run(d,4,{handbrake:true})
      assert.equal(d.distance,stoppedAt)
      assert.equal(d.gear,1)
      assert.ok(d.pose.brake>.95)
      run(d,3)
      assert.equal(d.distance,stoppedAt)
      run(d,.15,{brake:1})
      assert.equal(d.gear,-1)
      run(d,1.3,{brake:1})
      assert.equal(d.gear,-1)
      assert.ok(d.pose.reversing)
      assert.ok(d.distance<stoppedAt-1.6)
      assert.ok(d.motion!.forward< -2)
      run(d,1.4,{gas:1})
      assert.equal(d.gear,1)
      assert.equal(d.pose.reversing,false)
      assert.ok(d.motion!.forward>0)
    }
  })
}

test('Cruise is opt-in, works while lifting off, and yields to all pedals and recovery',()=>{
  const d=new Drive(pass,'r34',1,true)
  const car=d.motion!
  for(const stop of [{brake:.3},{gas:.3},{handbrake:true}]){
    d.moveTo(-116,0)
    car.toggleCruise()
    car.changeCruise(1)
    assert.equal(car.cruise,0)
    run(d,2.1,{gas:1})
    const speed=d.speed
    car.toggleCruise()
    run(d,.36,{gas:1})
    run(d,2)
    assert.ok(Math.abs(car.cruise-speed)<.15)
    assert.ok(Math.abs(d.speed-speed)<.45)
    car.changeCruise(-1)
    const lower=car.cruise*3.6
    assert.ok(lower<speed*3.6+.5)
    assert.ok(Math.abs(lower%5)<1e-6)
    car.changeCruise(1)
    assert.ok(Math.abs(car.cruise*3.6-lower-5)<.01)
    run(d,dt,stop)
    assert.equal(car.cruise,0)
  }
  car.toggleCruise()
  d.moveTo(530,0,Math.PI)
  assert.equal(car.cruise,0)
  assert.equal(d.speed,0)
  assert.equal(d.pose.signal,0)
  assert.equal(d.pose.steer,0)
  const meters=d.odometer
  run(d,2,{gas:1})
  assert.ok(d.distance<530)
  assert.ok(d.odometer>meters)
})

test('Throttle is required for boost, including after releasing the accelerator',()=>{
  for(const key of ['night','bay','pass'] as const){
    const d=new Drive(new Course(key),'r34')
    run(d,1.5,{nitro:true,steer:1})
    assert.equal(d.distance,0)
    assert.equal(d.time,0)
    run(d,.8,{gas:1,nitro:true})
    assert.equal(d.boosting,true)
    const v=d.speed,fuel=d.fuel
    run(d,.35,{nitro:true})
    assert.ok(d.speed<v)
    assert.equal(d.fuel,fuel)
    assert.equal(d.boosting,false)
  }
})

test('The guardrail follows both ends of the rotated body and cuts cruise',()=>{
  const d=new Drive(pass,'supra',9,true)
  d.moveTo(-80,2)
  run(d,2,{gas:1})
  d.motion!.toggleCruise()
  const u={...neutral(),steer:1}
  for(let i=0;i<240;i++){
    d.tick(u)
    // The rail widens at the turnout. Test each actual corner at its own
    // station instead of combining the nose's x with the tail's station.
    const [w,l]=d.stats.hull
    for(const z of [-l,0,l])for(const x of [-w,w]){
      const station=d.distance+z*Math.cos(d.yaw)-x*Math.sin(d.yaw)
      const offset=d.offset+x*Math.cos(d.yaw)+z*Math.sin(d.yaw)
      const side=Math.sign(offset)
      assert.ok(Math.abs(offset)<pass.edge(station,side)+d.contacts.guards.offset(station,side))
    }
  }
  assert.ok(d.crashes>0)
  assert.equal(d.motion!.cruise,0)
  d.moveTo(d.distance,0)
  assert.equal(d.atRail,false)
})

// A driver sampling the road ten times per second. Only controls are applied
// to the model. No target position, yaw, speed or progress is written to it.
for(const digital of [false,true]){
  test('An entire lap of Hakone with '+(digital?'keyboard taps':'analogue inputs')+' in every car',()=>{
    for(const id of fleet){
      const d=new Drive(pass,id,1,true)
      const u=neutral()
      for(let i=0;i<600/dt&&d.distance<lapLength;i++){
        if(i%12===0){
          let curvature=.00001
          for(let x=0;x<Math.max(d.speed*2.3,40);x+=3)
            curvature=Math.max(curvature,Math.abs(pass.at(d.distance+x).bend))
          const target=Math.min(23,Math.sqrt(6.2/curvature))
          const ahead=pass.at(d.distance+clamp(d.speed*.73,6,25))
          const here=pass.at(d.distance,d.offset)
          const turn=angle(Math.atan2(ahead.x-here.x,here.z-ahead.z)-here.heading-d.yaw)*(1.3+.122*d.speed)
          u.steer=digital?(Math.abs(turn)>.22?Math.sign(turn):0):clamp(turn,-1,1)
          u.gas=digital?+(d.speed<target):clamp((target-d.speed)*.41,0,1)
          u.brake=digital?+(d.speed>target+2.75):clamp((d.speed-target)*.31,0,1)
        }
        d.tick(u)
        if(d.atRail)assert.fail(id+' hit a rail at '+d.distance)
      }
      assert.ok(d.distance>=lapLength&&d.odometer>lapLength*.99,id)
      assert.equal(d.done,null)
      assert.equal(d.gates.length,0)
      assert.equal(d.crashes,0)
    }
  })
}

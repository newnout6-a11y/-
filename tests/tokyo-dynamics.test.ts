import test from 'node:test'
import assert from 'node:assert/strict'
import {fleet,type CarId} from '../src/tokyo/cars'
import {Course,clamp} from '../src/tokyo/course'
import {Drive,dt,neutral,type Controls} from '../src/tokyo/drive'
import {VehicleDynamics} from '../src/tokyo/vehicle'
import {Wheel,differential,patch} from '../src/tokyo/physics/tyres'
import {TyreMarks} from '../src/tokyo/graphics/tyreMarks'

const {abs,hypot,max}=Math
const flat=new Course('night')
const mountain=new Course('pass')

// Use the straight and level approach as an open test pad without walls.
function pad(id:CarId,speed:number,assisted=true){
  const car=new VehicleDynamics(flat,id)
  car.set(-215,0)
  car.assisted=assisted
  const u=neutral()
  const step=()=>{
    car.accelerate(u,dt)
    car.advance(flat,dt)
    car.finish(dt)
  }
  u.gas=1
  let ticks=0
  while(car.speed<speed&&ticks<1800){step();ticks++}
  assert.ok(car.speed>=speed,id+' could not reach '+speed)
  return {car,u,step,time:ticks*dt}
}

test('Skyline responds to a steering tap at 80 km/h and quickly takes opposite lock',()=>{
  const {car,u,step}=pad('r34',80/3.6)
  u.gas=.24
  u.steer=1
  for(let i=0;i<12;i++)step()
  assert.ok(car.steer>.066&&car.steer<.11)
  assert.ok(car.omega>.135)
  for(let i=0;i<60;i++)step()
  assert.ok(car.x>.95)
  u.steer=-1
  for(let i=0;i<10;i++)step()
  assert.ok(car.steer<0)
})

test('fast turn-in remains available on throttle, without initiating a drift',()=>{
  for(const id of fleet){
    const {car:c,u,step}=pad(id,120/3.6)
    u.steer=1
    for(let i=0;i<12;i++)step()
    assert.ok(c.omega>.14,id+' initial yaw rate '+c.omega)
    for(let i=12;i<120;i++)step()
    assert.ok(c.x>3.4&&abs(c.slide)<.14,id+' sideways '+c.x)
    u.steer=0
    for(let i=0;i<156;i++)step()
    assert.ok(abs(c.slide)<.02&&abs(c.omega)<.07)
  }
})

test('assisted throttle, steering and a long handbrake pull sustain a controllable slide both ways',()=>{
  for(const id of fleet)for(const kmh of [50,68,90,110])for(const side of [-1,1]){
    const {car:c,u,step}=pad(id,kmh/3.6)
    const label=id+' at '+kmh+' km/h'
    let peak=0,held=0,opposite=0,locked=false
    for(let i=0;i<480;i++){
      const t=i*dt
      u.steer=t<2.1?side:0
      u.handbrake=t>.12&&t<1.82
      u.gas=+(t<2.2)
      step()
      const slip=side*c.slide
      peak=max(peak,abs(c.slide))
      if(slip>.14&&c.speed>9){
        held+=dt
        if(c.steer*side<-.02)opposite+=dt
      }
      locked||=c.wheels[2].speed===0&&c.wheels[3].speed===0
    }
    assert.ok(locked&&peak>.26&&peak<.75,label+' angle '+peak)
    assert.ok(held>1.3&&opposite>1.1,label+' duration '+held+', counter '+opposite)
    assert.ok(c.forward>7&&abs(c.slide)<.035&&abs(c.omega)<.07,label+' recovery')
  }
})

test('a short keyboard flick initiates a drift and releasing the wheel settles it under power',()=>{
  for(const id of fleet)for(const kmh of [50,60,75,90,110]){
    const {car:c,u,step}=pad(id,kmh/3.6)
    let peak=0,drift=0
    for(let i=0;i<264;i++){
      u.steer=+(i<46)
      u.handbrake=i>=15&&i<25
      step()
      peak=max(peak,c.slide)
      if(c.slide>.14)drift+=c.speed*dt
    }
    assert.ok(drift>5&&peak<.61,id+' '+kmh+' drift '+drift)
    assert.ok(c.forward>9&&abs(c.slide)<.03&&abs(c.omega)<.08,id+' '+kmh+' exit')
  }
})

test('the first Hakone corner can be linked on a digital throttle in free drive and the timed event',()=>{
  for(const free of [false,true]){
    const d=new Drive(mountain,'r34',45,free),u={...neutral(),gas:1}
    const start=free?75:72
    for(let i=0;i<1200&&d.distance<178;i++){
      u.steer=+(d.distance>start&&d.distance<start+30)
      u.handbrake=d.distance>start+2&&d.distance<start+8
      d.tick(u)
      assert.ok(!d.atRail,'rail contact at '+d.distance)
    }
    assert.ok(d.distance>=178&&d.bestDrift>38&&d.crashes===0)
    assert.ok(abs(d.slip)<.04&&d.motion.forward>25)
    assert.equal(d.score>0,!free)
    d.dispose()
  }
})

test('combined slip never spends the contact force twice, in either direction',()=>{
  const tyre=new Wheel()
  for(const v of [-60,-5,-.01,0,.01,5,60])for(const lat of [-19,0,19]){
    for(const brake of [0,12000])for(const load of [0,1300,6400]){
      tyre.reset(v)
      tyre.load=load
      patch(tyre,dt,v,lat,3500,brake,15,1.13,.145,.84)
      assert.ok(hypot(tyre.fx,tyre.fy)<=1.13*load+1e-6)
      assert.ok(tyre.fy*lat<=0)
      assert.ok(tyre.fx*(tyre.speed-v)>=-1e-6)
      assert.ok(Number.isFinite(tyre.speed)&&tyre.heat>=0&&tyre.heat<=1)
      if(!load)assert.equal(hypot(tyre.fx,tyre.fy),0)
    }
  }
  const left=new Wheel(),right=new Wheel()
  left.speed=28;right.speed=19
  const transfer=differential(left,right,2500,.25)
  assert.ok(transfer>0&&transfer<1250)
  assert.equal(differential(right,left,2500,.25),-transfer)
})

test('load transfers rearward under power and outward when turning, with Ackermann steering',()=>{
  for(const id of fleet){
    const {car:c,u,step}=pad(id,16)
    const [fl,fr,rl,rr]=c.wheels
    assert.ok(fl.load+fr.load<c.mass*9.80665*c.tune.front)
    assert.ok(rl.fx>2000&&rr.fx>2000)
    if(id==='r34')assert.ok(fl.fx>1000&&fr.fx>1000)
    else assert.ok(fl.fx<0&&fr.fx<0,'a free front wheel takes energy to spin up')
    u.steer=1
    for(let i=0;i<32;i++)step()
    assert.ok(fl.load>fr.load&&rl.load>rr.load)
    assert.ok(abs(fl.load+fr.load+rl.load+rr.load-c.mass*9.80665)<.01)
    assert.ok(fr.steer>fl.steer&&fl.steer>0)
    assert.ok(c.roll>0&&c.omega>0)
    // The unloaded inside tyre of an AWD car can outspin the outside
    // tyre under power. Compare the ground speeds at each patch instead.
    assert.ok(fl.speed/(1+fl.slipRatio)>fr.speed/(1+fr.slipRatio))
    if(!c.tune.awd)assert.ok(fl.speed>fr.speed)
    u.handbrake=true
    for(let i=0;i<30;i++)step()
    assert.equal(rl.speed,0);assert.equal(rr.speed,0)
    assert.ok(fl.speed>10&&fr.speed>10)
    assert.ok(rl.heat>.7&&rr.heat>.7)
    u.handbrake=false
    for(let i=0;i<18;i++)step()
    assert.ok(rl.speed>5&&rr.speed>5)
  }
})

test('all six powertrains reach 100 km/h and stop on ABS without a wheel lock at speed',()=>{
  const times:Partial<Record<CarId,number>>={}
  for(const id of fleet){
    const {car,u,step,time}=pad(id,100/3.6)
    times[id]=time
    const start=car.s
    u.gas=0;u.brake=1
    for(let i=0;i<540&&car.speed;i++){
      step()
      if(car.speed>5)assert.ok(car.wheels.every(w=>w.speed>1),id+' locked a wheel')
      if(i===48)assert.ok(car.wheels[0].load*2>car.mass*9.80665*car.tune.front)
    }
    assert.equal(car.speed,0)
    assert.ok(car.s-start>28&&car.s-start<46,id+' braking distance '+(car.s-start))
    assert.ok(time>3.3&&time<9)
  }
  assert.ok(times.italia!<times.r34!&&times.r34!<times.supra!&&times.supra!<times.lada!)
})

test('a sprung chassis unloads, compresses and settles without a permanent bias',()=>{
  const {car,u,step}=pad('r34',0)
  u.gas=0
  car.heave=.125
  step()
  assert.ok(car.wheels.every(w=>w.load===0))
  let compressed=false
  for(let i=0;i<300;i++){
    step()
    if(car.support>1.1)compressed=true
  }
  assert.ok(compressed)
  assert.ok(abs(car.heave)<1e-5&&abs(car.vertical)<1e-4)
  assert.equal(car.speed,0)
  assert.ok(car.wheels.every(w=>w.load>0))
})

test('identical fixed steps yield identical motion across frame rates and ignore invalid time',()=>{
  const run=(stride:number)=>{
    const d=new Drive(mountain,'r34',45,true)
    const part=(steps:number,input:Partial<Controls>)=>{
      const u={...neutral(),...input}
      for(let i=0;i<steps;i+=stride)d.tick(u,dt*stride)
    }
    part(288,{gas:1})
    part(24,{gas:1,steer:-1})
    part(36,{gas:1,steer:-1,handbrake:true})
    part(24,{gas:1})
    part(24,{steer:1,gas:1})
    part(36,{})
    const time=d.time
    for(const bad of [NaN,0,-dt,Infinity])d.tick(neutral(),bad)
    assert.equal(d.time,time)
    const result=[d.distance,d.offset,d.speed,d.drift,d.slip,d.yaw,...d.motion.wheels.map(w=>w.speed)]
    d.dispose()
    return result
  }
  const reference=run(1)
  assert.ok(reference[3]>5)
  assert.deepEqual(run(2),reference)
  assert.deepEqual(run(4),reference)
})

test('letting go of the steering never follows a bend by itself',()=>{
  for(const assisted of [true,false]){
    const c=new VehicleDynamics(mountain,'r34')
    c.set(99,0)
    c.assisted=assisted
    const here=mountain.at(c.s)
    c.forward=19
    c.wheels.forEach(w=>w.reset(19))
    const u=neutral()
    for(let i=0;i<96;i++){
      c.accelerate(u,dt);c.advance(mountain,dt);c.finish(dt)
    }
    const end=mountain.at(c.s)
    assert.ok(abs(end.heading-here.heading)>.11)
    assert.ok(abs(c.steer)<.001&&abs(c.yaw+end.heading-here.heading)<.004)
    assert.ok(c.x<-.7)
  }
})

for(const direction of [-1,1]){
  test('manual drift '+(direction<0?'left':'right')+' can be held and caught on the throttle',()=>{
    const {car:c,u,step}=pad('supra',22,false)
    let held=0,peak=0,metres=0
    for(let i=0;i<720;i++){
      const t=i*dt
      u.gas=t<.36?1:t<3.56?.75:0
      u.handbrake=t>=.16&&t<.36
      if(t<.36)u.steer=direction
      else if(i%12===0){
        // Test driver samples the heading of the front patch at 10 Hz.
        // Only the steering axis is sent to the vehicle, never a pose.
        const align=Math.atan2(c.right+c.omega*c.tune.wheelbase*(1-c.tune.front),c.forward)
        const target=t<3.56?.42*direction:0
        const rate=target?9*direction/c.forward:0
        const delta=align+direction*(target?.075:.015)+.25*(target-c.slide)+.34*(rate-c.omega)
        u.steer=clamp(delta/c.steeringLock,-1,1)
      }
      step()
      peak=max(peak,c.slide*direction)
      if(c.slide*direction>.14&&c.steer*direction<-.018&&c.omega*direction>.1){
        held+=dt;metres+=c.speed*dt
      }
    }
    assert.ok(peak>.32&&peak<.76)
    assert.ok(held>2.6&&metres>58)
    assert.ok(c.speed>16&&abs(c.slide)<.025&&abs(c.omega)<.05)
  })
}

test('handbrake on a straight, a spin, wall contact and reverse do not award a drift',()=>{
  const d=new Drive(mountain,'r34',45,true)
  const u={...neutral(),gas:1}
  for(let i=0;i<270;i++)d.tick(u)
  for(let i=0;i<75;i++)d.tick({...u,handbrake:true})
  assert.equal(d.drift,0)
  const c=d.motion
  d.slip=.4;c.forward=14;d.speed=15;c.wheels[2].heat=1
  assert.ok(d.sliding)
  c.omega=3
  assert.ok(!d.sliding)
  c.omega=0;c.forward=-14
  assert.ok(!d.sliding)
  c.forward=14;c.wheels[2].heat=c.wheels[3].heat=0;c.wheels[1].heat=1
  assert.ok(!d.sliding)
  c.contact=.17
  d.tick(neutral())
  assert.ok(d.atRail&&!d.sliding)
  d.dispose()
})

test('tyre marks need slipping tyres, stay on the road and reset between outings',()=>{
  const d=new Drive(mountain,'r34',45,true),marks=new TyreMarks()
  for(let i=0;i<280;i++){d.tick({ ...neutral(),gas:1 });marks.update(d)}
  assert.equal(marks.object.visible,false)
  for(let i=0;i<38;i++){d.tick({ ...neutral(),handbrake:true });marks.update(d)}
  assert.ok(marks.object.visible)
  const {position,tint}=marks.object.geometry.attributes
  assert.ok('version' in position&&position.version>0)
  let drawn=0
  for(let i=0;i<tint.count;i++)if(tint.getX(i)>0){
    assert.ok(abs(position.getY(i)-mountain.at(d.distance).y)<.26)
    drawn++
  }
  assert.ok(drawn>=16)
  marks.update()
  assert.ok(!marks.object.visible)
  marks.dispose();d.dispose()
})

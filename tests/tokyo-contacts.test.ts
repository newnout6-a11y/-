import test from 'node:test'
import assert from 'node:assert/strict'
import {Course} from '../src/tokyo/course'
import {lapLength} from '../src/tokyo/hakone'
import {Drive,dt,neutral} from '../src/tokyo/drive'
import {Chassis} from '../src/tokyo/physics/chassis'
import {Contacts} from '../src/tokyo/physics/contacts'
import {Guardrails,railAt,shoulder} from '../src/tokyo/physics/guardrails'
import {VehicleDynamics} from '../src/tokyo/vehicle'

const pass=new Course('pass'),city=new Course('night')
const body=(mass=1495)=>new Chassis([.95,2.24],mass,2500)
function step(c:Contacts,...actors:Chassis[]){
  for(const a of actors)a.begin(dt,c.course.at(a.s))
  c.step(actors,dt)
}

test('open gravel runs to the fence, with a continuous taper and no asphalt-edge collision',()=>{
  for(const [s,side] of [[208,1],[1090,-1],[6361,-1],[6361,1],[6361+lapLength,1]]){
    const c=new Contacts(pass,[],()=>{}),a=body()
    const edge=pass.edge(s,side)
    assert.equal(railAt(pass,s,side),undefined)
    assert.equal(shoulder(s,side),1.42)
    a.s=s;a.x=side*(edge-2.7);a.yaw=side*Math.PI/2;a.forward=11
    let far=0
    for(let k=0;k<65&&!a.contact;k++){
      step(c,a)
      far=Math.max(far,Math.abs(a.x)+a.extent-edge)
    }
    assert.ok(far>1.16&&far<1.52,'extent on gravel '+far)
    assert.ok(a.contact>0)
    assert.equal(c.guards.revision,0)
    c.dispose()
  }
  for(let s=0;s<lapLength;s+=2)for(const side of [-1,1]){
    const w=shoulder(s,side)
    if(w>0)assert.equal(railAt(pass,s,side),undefined)
    assert.ok(Math.abs(w-shoulder(s+2,side))<.27)
  }
  assert.equal(shoulder(6550,1),0)
  assert.equal(shoulder(208,-1),0)
})

test('only wheels on loose gravel lose grip and create drag, recovery clears them',()=>{
  const car=new VehicleDynamics(pass,'r34')
  const run=(x:number)=>{
    car.set(210,x)
    car.forward=20
    car.vertical=car.forward*pass.at(car.s).pitch/(1-pass.at(car.s).bend*x)
    for(const w of car.wheels)w.reset(20)
    car.accelerate(neutral(),dt)
    return car.forward
  }
  const road=run(0)
  assert.ok(car.wheels.every(w=>w.gravel===0))
  assert.ok(run(5)<road)
  assert.deepEqual(car.wheels.map(w=>w.gravel),[0,1,0,1])
  car.set(210,0)
  assert.ok(car.wheels.every(w=>w.gravel===0))
  run(-5)
  assert.ok(car.wheels.every(w=>w.gravel===0))
})

test('an apex reflector falls independently of the barrier and preserves car speed',()=>{
  const hits:string[]=[]
  const c=new Contacts(pass,[],p=>hits.push(p.kind)),a=body()
  const pole=c.props.find(p=>p.kind==='post'&&p.s===91)!
  a.s=pole.s-4;a.x=pole.x-.72;a.forward=21
  let rotation=0
  for(let k=0;k<29;k++){
    step(c,a)
    const w=pole.body!.angvel()
    rotation=Math.max(rotation,Math.hypot(w.x,w.z))
  }
  assert.deepEqual(hits,['post'])
  assert.ok(pole.hit&&rotation>15&&Math.abs(pole.rotation.w)<.88)
  assert.ok(a.speed>20)
  assert.equal(a.contact,0)
  assert.equal(c.guards.revision,0)
  c.dispose()
})

test('swept bumper bends the beam at moderate speed, tears both mounts at speed, and leaves masonry solid',()=>{
  for(const side of [-1,1])for(const [road,station,speed,kind] of [
    [pass,121,1,'intact'],[pass,121,3,'bend'],[pass,121,16,'beam'],[pass,128,43,'beam'],
    [pass,1,16,side===1?'tube':'beam'],[pass,500,16,'bridge'],
    [pass,7120,43,'intact'],[city,-130,43,'city']
  ] as const){
    const c=new Contacts(road,[],()=>{}),a=body()
    a.s=station;a.yaw=side*Math.PI/2;a.forward=speed
    a.x=side*(road.edge(station,side)-2.72)
    let struck=false,loose=false
    for(let i=0;i<100;i++){
      step(c,a)
      struck||=a.contact>0
      for(const p of c.props)if(p.rail){
        assert.equal(p.rail,kind)
        assert.ok(p.body&&p.body.mass()>0)
        if(kind==='beam')assert.equal(p.body.mass(),46)
        loose=true
      }
      const boundary=road.edge(a.s,side)+c.guards.offset(a.s,side)
      assert.ok(Math.abs(a.x)+a.extent<boundary+.09)
      assert.ok(a.speed<speed+.4)
    }
    assert.ok(struck)
    assert.equal(loose,kind!=='intact'&&kind!=='bend')
    assert.equal(c.guards.revision===0,kind==='intact')
    const deflection=c.guards.offset(station,side)
    if(kind==='city'||kind==='intact')assert.equal(deflection,0)
    else assert.ok(deflection>0)
    c.dispose()
  }
})

test('only the struck side changes, including both tiles of the lap seam, once per detached section',()=>{
  const g=new Guardrails(pass)
  assert.equal(g.strike(-1,1,.48,1495),undefined)
  assert.equal(g.version(0),0)
  assert.ok(g.strike(-1,1,16,1495)?.loose)
  assert.equal(g.missing(lapLength-2,1),true)
  assert.equal(g.missing(-2,-1),false)
  assert.equal(g.offset(0,1),g.offset(lapLength,1))
  assert.ok(g.version(0)>0&&g.version(lapLength-100)>0)
  assert.equal(g.strike(lapLength-1,1,80,1495),undefined)
  assert.equal(g.revision,1)
})

test('steering into a rail from the start breaks it, X preserves damage until a new drive',()=>{
  const d=new Drive(pass,'r34',0,true),u={...neutral(),gas:1}
  for(let i=0;i<900&&!d.contacts.props.some(p=>p.rail);i++){
    if(d.speed>16)u.steer=-1
    d.tick(u)
  }
  const piece=d.contacts.props.find(p=>p.rail)!
  assert.ok(piece?.body&&piece.body.linvel().y!==0)
  assert.ok(d.crashes>0&&d.impact>0)
  const version=d.contacts.guards.revision
  d.recover()
  assert.equal(d.speed,0)
  assert.equal(d.contacts.guards.revision,version)
  assert.ok(d.contacts.props.includes(piece))
  d.tick({...neutral(),gas:1})
  assert.ok(piece.body)
  d.dispose()
  const fresh=new Drive(pass,'r34',0,true)
  assert.equal(fresh.contacts.guards.revision,0)
  fresh.dispose()
})

test('vehicle collisions conserve planar momentum and a clear pass does not trigger a hit',()=>{
  for(const mass of [1000,1495,2400])for(const offset of [0,-1.36,1.36,2.15]){
    const c=new Contacts(city,[],()=>{}),a=body(),b=body(mass)
    a.s=-110;b.s=-105;a.forward=38;b.forward=16;b.x=offset
    for(let i=0;i<65&&!a.trafficHit;i++)step(c,a,b)
    assert.equal(a.trafficHit,offset!==2.15)
    assert.ok(Math.abs(a.mass*(a.progress-38)+b.mass*(b.progress-16))<.1)
    assert.ok(Math.abs(a.mass*a.roadLateral+b.mass*b.roadLateral)<.1)
    if(Math.abs(offset)===1.36)assert.ok(Math.abs(a.omega)>.1&&Math.abs(b.omega)>.1)
    c.dispose()
  }
})

test('a low-speed nudge retains the board, a fast hit separates the measured timber groups without losing mass',()=>{
  for(const speed of [2,19,41]){
    const c=new Contacts(pass,[],()=>{}),a=body()
    const board=c.props.find(p=>p.kind==='board')!
    a.s=board.s-3;a.x=board.x-.65;a.forward=speed
    for(let i=0;i<160&&!c.props.some(p=>p.hit);i++)step(c,a)
    const debris=c.props.filter(p=>p.hit)
    assert.equal(debris.length,speed===2?1:speed===19?2:5)
    assert.ok(Math.abs(debris.reduce((m,p)=>m+p.body!.mass(),0)-13)<.001)
    c.dispose()
  }
})

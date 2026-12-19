import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Garage,dayKey,interval,perSection,perStop,restore} from '../src/tokyo/profile'
import {cars,stock} from '../src/tokyo/cars'
import {sights} from '../src/tokyo/tour'
import {Drive,neutral,type Result} from '../src/tokyo/drive'
import {Course} from '../src/tokyo/course'

function memory(){
  let value:string|null=null
  return {getItem:()=>value,setItem:(_:string,v:string)=>{value=v}}
}
const finish:Result={route:'night',car:'r34',completed:true,time:64.917,distance:2880,
  score:720,close:5,overtakes:11,drift:0,bestDrift:0,place:1,gates:2,combo:3,
  crashes:0,maxSpeed:211,objective:true,active:true}

test('The first drive is an untimed outing with two owned vehicles and a reachable first goal',()=>{
  const p=restore()
  assert.equal(p.tour,true)
  assert.equal(p.route,'pass')
  assert.equal(p.selected,'r34')
  assert.deepEqual(p.owned,['r34','lada'])
  assert.equal(p.goal,'supra')
  assert.ok(cars[p.goal].price<=perStop*4+Math.floor(9300/interval)*perSection)
  assert.equal(restore({route:'bay',tour:true}).route,'pass')
  assert.equal(restore({route:'bay',tour:false}).route,'bay')
})

test('An unavailable or malformed local profile never prevents a drive',()=>{
  const offline=new Garage({getItem(){throw Error()},setItem(){throw Error()}})
  assert.equal(offline.persisted,false)
  offline.travel(interval)
  assert.equal(offline.data.cash,perSection)
  const invalid=new Garage({getItem(){return '{'},setItem(){}})
  assert.equal(invalid.data.selected,'r34')
  assert.equal(restore({cash:NaN}).cash,0)
  assert.equal(restore({selected:'supra',cash:-2}).selected,'r34')
  assert.deepEqual(restore({visited:['tea','tea','alien']}).visited,['tea'])
})

test('an existing garage inherits sunrise and remembers a return to sunset',()=>{
  const store=memory()
  store.setItem('save',JSON.stringify({prefs:{quality:2,lights:false},cash:2100}))
  const g=new Garage(store)
  assert.equal(g.data.prefs.dawn,true)
  g.data.prefs.dawn=false
  g.save()
  const p=new Garage(store).data
  assert.equal(p.prefs.dawn,false)
  assert.equal(p.prefs.lights,false)
  assert.equal(p.prefs.quality,2)
  assert.equal(p.cash,2100)
})

test('Cruise rewards carry fractional sections across cars, stops and reloads',()=>{
  const store=memory()
  const a=new Garage(store)
  assert.equal(a.travel(interval-1),0)
  assert.equal(a.select('lada'),true)
  const b=new Garage(store)
  assert.equal(b.travel(1,sights[3]),perSection+perStop)
  assert.equal(b.travel(0,sights[3]),0)
  assert.equal(b.travel(-100),0)
  assert.equal(b.travel(0,{...sights[1]}),0)
  assert.equal(b.travel(interval*4+2),perSection*4)
  const p=new Garage(store).data
  assert.equal(p.driven,interval*5+2)
  assert.deepEqual(p.visited,[sights[3].id])
  assert.equal(p.cash,perSection*5+perStop)
})

const pass=new Course('pass')
function corner(d:Drive,until:number){
  const input={...neutral(),gas:1}
  for(let i=0;i<1200&&d.distance<until;i++){
    input.steer=+(d.distance>=75&&d.distance<105)
    input.handbrake=d.distance>=77&&d.distance<83
    d.tick(input)
  }
  assert.ok(d.distance>=until)
}
test('A clean drift banks once on exit, carries through X and a reload, and leaves the timed book alone',()=>{
  const store=memory(),g=new Garage(store),d=new Drive(pass,'r34',45,true)
  corner(d,114)
  assert.ok(d.driftRun>20)
  assert.equal(g.deposit(d,false,true),undefined)
  assert.equal(g.data.cash,0)
  corner(d,165)
  const metres=Math.round(d.bestDrift)
  assert.ok(metres>=38)
  assert.deepEqual(g.deposit(d,false),{drift:metres,amount:metres,record:true,stop:undefined})
  assert.equal(g.deposit(d,false,true),undefined)
  d.recover()
  assert.equal(g.deposit(d,false,true),undefined)
  d.moveTo(0,1.81)
  corner(d,165)
  assert.equal(g.deposit(d,false)?.record,false)
  const saved=new Garage(store).data
  assert.equal(saved.cash,metres*2)
  assert.equal(saved.cleanDrift,saved.cash)
  assert.equal(saved.longestDrift,metres)
  assert.equal(saved.records.pass.drift,0)
  assert.equal(saved.driven,Math.floor(d.odometer))
  assert.equal(d.score,0)
  d.dispose()
})

test('Trials, a barrier hit, a recovery mid-slide and an event cannot grant cruise rewards',()=>{
  for(const cause of ['trial','wall','recover','event']){
    const g=new Garage(memory()),d=new Drive(pass,'r34',45,cause!=='event')
    corner(d,114)
    assert.ok(d.driftRun>13)
    if(cause==='recover')d.recover()
    if(cause==='wall'){
      d.motion.contact=.52
      d.tick(neutral())
      assert.equal(d.driftRun,0)
    }
    if(cause==='trial'||cause==='event')corner(d,165)
    assert.equal(g.deposit(d,cause==='trial',true),undefined)
    assert.equal(g.data.cash,0)
    assert.equal(g.data.longestDrift,0)
    d.dispose()
  }
  assert.equal(restore({cleanDrift:10,longestDrift:999}).longestDrift,10)
})

test('Previewing a locked vehicle cannot spend or select it, and paint is saved per vehicle',()=>{
  const store=memory(),g=new Garage(store)
  g.start('pass',true,true)
  assert.equal(g.data.trials,1)
  assert.equal(g.data.outings,0)
  assert.equal(g.select('supra'),false)
  g.customize('supra',{...stock('supra'),paint:0})
  assert.deepEqual(g.data.livery.supra,stock('supra'))
  assert.equal(g.purchase('supra'),false)
  g.data.cash=cars.supra.price
  assert.equal(g.purchase('supra'),true)
  assert.equal(g.purchase('supra'),false)
  assert.equal(g.data.cash,0)
  assert.notEqual(g.data.goal,'supra')
  const look={...stock('supra'),spokes:true,rim:3,satin:true,paint:0x1c4540}
  g.customize('supra',look)
  assert.equal(g.select('r34'),true)
  const next=new Garage(store)
  assert.deepEqual(next.data.livery.supra,look)
  assert.deepEqual(next.data.livery.r34,stock('r34'))
})

test('A timed goal pays its daily bonus once and the ad grant only applies to its own result',()=>{
  const g=new Garage(memory())
  const today=dayKey(new Date('2026-12-15T14:59:59Z'))
  const tomorrow=dayKey(new Date('2026-12-15T15:00:00Z'))
  assert.notEqual(today,tomorrow)
  const a=g.settle(finish,today)
  assert.equal(a.bonus,400)
  const base=g.data.cash
  assert.equal(g.double(a),true)
  assert.equal(g.double(a),false)
  assert.equal(g.data.cash,base*2)
  assert.equal(g.data.ads,1)
  const b=g.settle(finish,today)
  assert.equal(b.bonus,0)
  g.start('bay',false)
  assert.equal(g.double(b),false)
  const c=g.settle(finish,tomorrow)
  assert.equal(c.bonus,400)
  assert.equal(g.double(b),false)
  assert.equal(g.double(c),true)
  assert.equal(g.data.records.night.time,64917)
})

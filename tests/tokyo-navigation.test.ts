import test from 'node:test'
import assert from 'node:assert/strict'
import {Course} from '../src/tokyo/course'
import {Drive,neutral} from '../src/tokyo/drive'
import {lap,lapLength} from '../src/tokyo/hakone'
import {sights,parkedAt} from '../src/tokyo/tour'
import {canStart,itinerary,stopPosition,project,openGuide,traceRoad,distanceLabel,directions} from '../src/tokyo/navigation'

const track=new Course('pass')
test('map opens on the current stop or its destination and never mutates the trip',()=>{
  const d=new Drive(track,'r34',45,true)
  d.moveTo(807,2)
  assert.equal(openGuide(d).index,1)
  d.destination=sights[3]
  const map=openGuide(d)
  assert.equal(map.index,3)
  assert.equal(map.target,sights[3])
  assert.deepEqual(map.position,{s:807,x:2,yaw:0})
  map.index=7
  assert.equal(d.destination,sights[3])
  assert.equal(d.odometer,0)
  assert.deepEqual(openGuide(undefined,true),{index:0,events:true})
})

test('departure follows the shortest arc from the pass and keeps the driver’s actual heading mid-trip',()=>{
  const to=sights.at(-1)!
  assert.equal(itinerary(to).distance,450)
  assert.equal(itinerary(to).departure.yaw,Math.PI)
  assert.equal(itinerary(sights[1]).sign,1)
  assert.equal(itinerary(to,{s:70,x:3,yaw:0}).distance,to.s-70)
  assert.equal(itinerary(to,{s:70,x:3,yaw:Math.PI}).distance,520)
  assert.equal(itinerary(to,{s:to.s+21,x:0,yaw:0}).distance,0)
  assert.equal(distanceLabel(9299,true),'9,3 км')
  assert.equal(distanceLabel(995,false),'1.0 km')
  assert.equal(distanceLabel(82.1,true),'82 м')
})

test('a tiny reverse step across the pass never generates an out-of-range sample',()=>{
  for(const value of [-1e-14,-1e-320,-lapLength,lapLength,2*lapLength,-.1]){
    assert.ok(lap(value)>=0&&lap(value)<lapLength)
    assert.ok(Number.isFinite(track.at(value).x))
  }
  assert.equal(project(lapLength).x,project(0).x)
  assert.equal(traceRoad(0,100,-1).includes('NaN'),false)
  for(const point of sights){
    const {x,y}=project(point.s)
    assert.ok(x>0&&x<100&&y>0&&y<100)
    const {s,x:slot}=stopPosition(point)
    assert.equal(parkedAt(s,slot,0),point)
    assert.equal(parkedAt(s,-slot,0),undefined)
    assert.equal(parkedAt(s,slot,1.5),undefined)
    assert.equal(canStart(point,[]),point.id==='pass')
    assert.ok(canStart(point,[point.id]))
  }
})

test('fast travel cannot discover a stop or rack up mileage by itself',()=>{
  const d=new Drive(track,'lada',45,true)
  for(const point of sights){
    const {s,x}=stopPosition(point)
    d.moveTo(s,x)
    for(let i=0;i<120;i++)d.tick(neutral())
    assert.equal(d.discovered,undefined)
    assert.equal(d.stopped,point)
    assert.equal(d.odometer,0)
  }
})

test('a destination survives other signs, a missed parking bay, turning around and the lap seam',()=>{
  const falls=sights[1],workshop=sights[8]
  const d={destination:falls,sightseeing:sights[0],time:0,distance:0,yaw:0}
  assert.equal(directions(d,true),'До цели · 930 м')
  assert.equal(directions({...d,destination:workshop,yaw:Math.PI},true),'До цели · 450 м')
  assert.equal(directions({...d,distance:falls.s-55},true),'P · Справа · 55 м')
  assert.equal(directions({...d,distance:falls.s+28},true),'P · Справа')
  assert.equal(directions({...d,distance:falls.s+40},false),'Turn around · 40 m')
  assert.equal(directions({...d,distance:falls.s+40,yaw:Math.PI},false),'P · Left · 40 m')
  assert.equal(directions({...d,distance:falls.s+1,stopped:falls},true),falls.jp)
  assert.equal(directions({...d,destination:undefined,time:4,distance:55},true),'')
  assert.equal(directions({...d,destination:undefined,sightseeing:undefined},true),'')
})

test('after driving into a bay the car must settle there to collect the stop once',()=>{
  const d=new Drive(track,'r34',45,true)
  const point=sights[1]
  d.destination=point
  const {s,x}=stopPosition(point)
  d.moveTo(s-45,1)
  d.motion!.set(s,x)
  d.odometer=45
  for(let i=0;i<72;i++)d.tick(neutral())
  assert.equal(d.discovered,undefined)
  assert.equal(d.destination,point)
  for(let i=0;i<12;i++)d.tick(neutral())
  assert.equal(d.discovered,point)
  assert.equal(d.destination,undefined)
  d.discovered=undefined
  for(let i=0;i<120;i++)d.tick(neutral())
  assert.equal(d.discovered,undefined)
})

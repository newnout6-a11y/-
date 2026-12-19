import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stat} from 'node:fs/promises'
import {allowOtherAudio,defaults,engineLayers,mixer,roadside} from '../src/tokyo/acoustics'
import {fleet} from '../src/tokyo/cars'
import {lapLength} from '../src/tokyo/hakone'
import {thumbstick,trigger} from '../src/tokyo/input'
import {Garage,restore} from '../src/tokyo/profile'
import {tunnel} from '../src/tokyo/tour'
import recordings from '../src/tokyo/media/sound/recordings.json' with {type:'json'}

test('Audio session requests mixing when supported and tolerates missing or locked APIs',()=>{
  const nav={audioSession:{type:'auto'}}
  allowOtherAudio(nav as unknown as Navigator)
  assert.equal(nav.audioSession.type,'ambient')
  allowOtherAudio({} as Navigator)
  allowOtherAudio(Object.freeze({audioSession:Object.freeze({type:'auto'})}) as unknown as Navigator)
})

test('Saved audio settings preserve silence and migrate old volumes independently',()=>{
  assert.deepEqual(mixer(),defaults)
  assert.deepEqual(mixer({motor:3,volume:NaN,road:-5,effects:0}),{...defaults,motor:1,road:0,effects:0})
  const old={...restore().prefs,sound:false,volume:0}
  assert.deepEqual(restore({prefs:old}).prefs,old)
  let value=''
  const store={getItem:()=>value,setItem:(_:string,v:string)=>{value=v}}
  const garage=new Garage(store)
  Object.assign(garage.data.prefs,{volume:.16,motor:.1,road:.65,effects:0,sound:false})
  garage.save()
  assert.deepEqual(new Garage(store).data.prefs,garage.data.prefs)
})

test('Local field recording cues are separated, compact and cover every engine profile',async()=>{
  const file=await stat(new URL('../src/tokyo/media/sound/hakone.mp3',import.meta.url))
  assert.ok(file.size>100000&&file.size<750000)
  let end=0
  for(const [start,length] of Object.values(recordings.loops)){
    assert.ok(start-end>=recordings.rate*.19)
    assert.ok(length>recordings.rate*.5)
    end=start+length
  }
  const profiles=new Set()
  for(const id of fleet){
    const idle=engineLayers(id,825,0)
    assert.ok(idle.layers[0].gain>0&&idle.layers[1].gain===0)
    profiles.add(idle.layers[0].rate)
    for(const load of [0,.32,1]){
      for(let rpm=600;rpm<=9600;rpm+=25){
        const {layers,cutoff}=engineLayers(id,rpm,load)
        assert.ok(cutoff>=300&&cutoff<7000)
        const total=Math.hypot(...layers.map(l=>l.gain))
        assert.ok(total>.15&&total<1)
        for(const layer of layers){
          assert.ok(layer.rate>=.3&&layer.rate<=2.4&&layer.gain>=0)
          assert.ok(layer.sample in recordings.loops)
        }
      }
    }
    assert.ok(engineLayers(id,3100,1).cutoff>engineLayers(id,3100,0).cutoff)
  }
  assert.equal(profiles.size,6)
})

test('The same route cues work on each lap in both directions and stay out of city events',()=>{
  const place=(s:number,x=0,v=0,yaw=0)=>roadside('pass',s,x,v,yaw)
  assert.deepEqual(place(930),place(930-lapLength))
  assert.ok(place(930,6).water>place(930,-2).water)
  assert.ok(place(930).pan>0&&place(930,0,0,Math.PI).pan<0)
  assert.equal(place(1690).water,0)
  assert.ok(place(4230).water>0&&place(3060).water>0)
  assert.ok(place(5280).birds>place(5280,0,30).birds*4)
  const bore=place((tunnel[0]+tunnel[1])/2)
  assert.equal(bore.echo,1)
  assert.equal(bore.birds,0)
  assert.equal(place(tunnel[1]+25).echo,0)
  for(const route of ['night','bay'] as const){
    assert.deepEqual(roadside(route,930,0,0,0),{echo:0,birds:0,water:0,pan:0})
  }
})

test('Idle gamepad noise cannot apply pedal or steering input',()=>{
  for(const v of [-.02,0,.03,.06])assert.equal(trigger(v),0)
  assert.equal(trigger(1),1)
  assert.ok(trigger(.38)>0&&trigger(.38)<.38)
  assert.ok(Math.abs(thumbstick(-.11))===0)
  assert.equal(thumbstick(1),1)
  assert.equal(thumbstick(-1),-1)
})

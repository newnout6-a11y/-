import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {Course} from '../src/tokyo/course'
import {standLevels} from '../src/tokyo/graphics/standLevels'
import {decodeLandscape} from '../src/tokyo/graphics/landscape'
import {lights,passLight,sunPosition} from '../src/tokyo/graphics/light'
import sheets from '../src/tokyo/media/world/grove.json'
import type {Scenery} from '../src/tokyo/graphics/assets'
import {angle,lap,lapLength,ribbon} from '../src/tokyo/hakone'
import {along,baseEdge,closestSight,inTunnel,parking,roadEdge,rollingBridge,sights,tunnel} from '../src/tokyo/tour'

const track=new Course('pass')
const binary=async (key:string)=>gunzipSync(await readFile(new URL('../src/tokyo/media/world/'+key+'.bin',import.meta.url)))
const close=(a:number,b:number,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<=tolerance,a+' vs '+b)

test('two sun directions match the baked horizons and only invalidate the pass on change',()=>{
  const light=lights('pass',{} as Scenery)
  assert.equal(passLight(light,false),false)
  assert.equal(passLight(light,true),true)
  const sun=light.uSun.value
  close(Math.atan2(sun.x,sun.z)*180/Math.PI,161)
  close(Math.asin(sun.y)*180/Math.PI,12.6)
  assert.equal(passLight(light,true),false)
  assert.equal(passLight(light,false),true)
  assert.ok(sun.equals(sunPosition('pass')))
  for(const route of ['night','bay'] as const){
    const light=lights(route,{} as Scenery)
    assert.equal(passLight(light,true),false)
    assert.ok(light.uSun.value.equals(sunPosition(route)))
  }
})

test('the launch blends sky exposure and swaps the horizons only under diffuse light',()=>{
  const l=lights('pass',{} as Scenery)
  for(const start of [true,false]){
    let swaps=0,last=l.uDawn.value
    for(let i=0;i<=64;i++){
      const fraction=start?1-i/64:i/64
      if(passLight(l,true,fraction)){
        swaps++
        assert.ok(l.uDirect.value.length()<.12)
      }
      assert.ok(Math.abs(last-l.uDawn.value)<.045)
      assert.ok((l.uDawn.value-last)*(start?1:-1)>=0)
      assert.ok(l.uAmbient.value.length()>.7)
      last=l.uDawn.value
    }
    assert.equal(swaps,1)
    assert.equal(last,start?1:0)
  }
  for(const x of [1,.58,.42,0]){
    assert.equal(passLight(l,false,x),false)
    assert.equal(l.uDawn.value,0)
    assert.equal(l.uDirect.value.x,1.88)
  }
})

test('both tree meshes stay resident throughout each fade, even in reverse or off the centre line',()=>{
  for(const direction of [-1,1])for(const radius of [8,19,34,56]){
    let active=0
    for(let k=0;k<=400;k++){
      const distance=direction>0?k:400-k
      active=standLevels(distance,radius,active)
      for(const shift of [-radius-14,0,radius+14]){
        const d=Math.max(0,distance+shift)
        if(d<62)assert.ok(active&1)
        if(d>27&&d<193)assert.ok(active&2)
        if(d>122)assert.ok(active&4)
      }
    }
  }
  assert.equal(standLevels(91,8,1)&1,1)
  assert.equal(standLevels(91,8,0)&1,0)
})

test('The open circuit is continuous in both directions including the wraparound',()=>{
  assert.equal(track.extent,9300)
  assert.equal(track.extent,lapLength)
  assert.ok(track.spec.length<track.extent)
  for(const s of [-9300.01,-.25,0,17.83,662.15,7169.85,9299.999,9300,3*lapLength+7]){
    assert.ok(lap(s)>=0&&lap(s)<lapLength)
    const a=track.at(s,3.3),b=track.at(s-3*lapLength,3.3)
    for(const k of ['x','y','z','pitch','heading','bend'] as const)close(a[k],b[k])
    close(along(s+.748,s),.748)
    close(along(s-.748,s),-.748)
  }
  let ascent=0,descent=0,sharp=0,flat=0
  for(let i=0;i<lapLength;i++){
    const a=ribbon[i],b=ribbon[lap(i+1)]
    close(Math.hypot(b.x-a.x,b.z-a.z),1,.00025)
    assert.ok(Math.abs(angle(b.heading-a.heading))<.036)
    assert.ok(Math.abs(a.pitch)<.08)
    assert.ok(Math.abs(a.bend-b.bend)<.003)
    ascent+=Math.max(0,b.y-a.y)
    descent+=Math.max(0,a.y-b.y)
    if(Math.abs(a.bend)>.012)sharp++
    if(Math.abs(a.bend)<.002)flat++
  }
  close(ascent,descent)
  // At least a tenth of the pass has a radius below 84 m. Preserve
  // stretches of at least 1.5 km in total where radius exceeds 500 m.
  assert.ok(ascent>95,'Missing the descent to the lake')
  assert.ok(sharp>lapLength*.1,'Hairpins: '+sharp)
  assert.ok(flat>1500,'Long radius: '+flat)
})

test('Each destination has a full-width centre and a tapered apron on the intended side',()=>{
  assert.equal(new Set(sights.map(s=>s.id)).size,9)
  for(const place of sights){
    const {s,side,apron}=place
    assert.equal(closestSight(s+lapLength),place)
    for(let progress=-60;progress<=60;progress+=.5){
      const p=s+progress
      assert.equal(closestSight(p),place)
      close(roadEdge(p,-side),baseEdge)
      close(track.edge(p,side),baseEdge+parking(p,side))
      if(Math.abs(progress)<=22)close(parking(p,side),apron)
      if(Math.abs(progress)>=56)close(parking(p,side),0)
      assert.ok(Math.abs(roadEdge(p,side)-roadEdge(p+.5,side))<.193)
      assert.equal(inTunnel(p),false)
    }
  }
})

test('the export restores negative heights, IEEE positions, wrapping colours and index deltas in place',()=>{
  // art/tokyo/landscape_codec.py, two height rows and one indexed triangle pair.
  const sample=Buffer.from('54473033f9fffffff8ffffff020000000200000001000000000000000104080b000000000300000006000000'+
    '0000000000000090083e3f40000000000000808080c0c0c00000000000001000e0414140'+
    'fa0b0bfa0b0bfa0b0bfa0b0bfa0b0bfa0b0bfa0b0bfa0b0b040302010401000000000000','hex')
  const raw=Uint8Array.from(sample).buffer
  assert.equal(decodeLandscape(raw),raw)
  assert.deepEqual([...new Int16Array(raw,28,4)],[-1,2,3,-4])
  for(let i=0;i<3;i++){
    assert.deepEqual([...new Float32Array(raw,44+i*20,3)],[i+.125,-4,9-i])
    assert.deepEqual([...new Uint8Array(raw,56+i*20,8)],Array(8).fill((250+11*i)%256))
  }
  assert.deepEqual([...new Uint16Array(raw,104)],[2,0,1,0,2,1])
  assert.throws(()=>decodeLandscape(raw),/encoding/)
  assert.throws(()=>decodeLandscape(Uint8Array.from(sample.subarray(0,101)).buffer),/Truncated/)
  sample[104]=10
  assert.throws(()=>decodeLandscape(Uint8Array.from(sample).buffer),/index/)
})

test('Triangulated valley clears the road and viaduct and covers the tunnel',async()=>{
  const packed=await binary('caldera')
  const bytes=Buffer.from(decodeLandscape(Uint8Array.from(packed).buffer))
  assert.equal(bytes.toString('ascii',0,4),'TG02')
  const ox=bytes.readInt32LE(4),oz=bytes.readInt32LE(8),step=bytes.readUInt32LE(12),size=bytes.readUInt32LE(16)
  const n=bytes.readUInt32LE(20)+bytes.readUInt32LE(24)
  let offset=28
  const heights=new Int16Array(size*size)
  for(let i=0;i<size*size;i++){
    heights[i]=bytes.readInt16LE(offset)+(i%size?heights[i-1]:0)
    offset+=2
  }
  let count=0
  for(let i=0;i<n;i++){
    const vertices=bytes.readUInt32LE(offset),indices=bytes.readUInt32LE(offset+4)
    offset+=8+vertices*20
    assert.equal(indices%3,0)
    const width=vertices>=65536?4:2
    for(let j=0;j<indices;j++){
      if(bytes.readUIntLE(offset,width)>=vertices)assert.fail('Out of range index in block '+i)
      offset+=width
    }
    count+=indices/3
  }
  assert.ok(count>450000)
  assert.equal(offset,bytes.byteLength)
  function elevation(s:number,side=0){
    const {x,y,z}=track.at(s,side)
    const i=Math.round((x-ox)/step),j=Math.round((z-oz)/step)
    return heights[j*size+i]*.02-y
  }
  for(let s=0;s<track.extent;s++){
    if(s<tunnel[0]-5||s>tunnel[1]+5){
      for(const x of [-3.56,0,3.56])assert.ok(elevation(s,x)<-.19,'Tarmac intersects hillside at '+s+' '+x)
    }
    if(s>tunnel[0]+5&&s<tunnel[1]-5){
      assert.ok(inTunnel(s)&&inTunnel(s-lapLength))
      assert.ok(elevation(s)>9.15,'Tunnel roof at '+s)
    }
    if(s>rollingBridge[0]+24&&s<rollingBridge[1]-24)assert.ok(elevation(s)<-18)
  }
  assert.ok(elevation(3060,55)<-4.5&&elevation(4230,55)<-6)
})

test('Forest and roadside assets contain indexed geometry and valid species for every stand',async()=>{
  const forest=await binary('woodland')
  assert.equal(forest.toString('ascii',0,4),'TG01')
  const count=forest.readUInt32LE(12)
  assert.ok(count>80000&&count<250000)
  assert.equal(forest.length,16+count*12)
  const seen=new Set<number>()
  for(let at=16;at<forest.length;at+=12){
    const species=forest[at+7]
    assert.ok(species<8&&forest[at+8]<10&&forest[at+6]>50)
    seen.add(species)
  }
  assert.equal(seen.size,8)
  for(const [key,expected,stride] of [['grove',16,10],['wild',32,9]] as const){
    const library=await binary(key)
    assert.equal(library.readUInt32LE(4),expected)
    let at=8,last=0
    for(let i=0;i<expected;i++){
      const n=library.readUInt32LE(at),k=library.readUInt32LE(at+4)
      assert.ok(k%3===0&&k>=60&&n<65536)
      if(i%2)assert.ok(k<last)
      last=k
      at+=8
      for(let j=0;j<n;j++){
        for(let a=0;a<stride;a++)assert.ok(Number.isFinite(library.readFloatLE(at+4*a)))
        for(const a of [6,7]){
          const u=library.readFloatLE(at+4*a)
          assert.ok(u>=0&&u<=1)
        }
        at+=stride*4
      }
      for(let j=0;j<k;j++,at+=2)assert.ok(library.readUInt16LE(at)<n)
      at+=(k%2)*2
    }
    assert.equal(at,library.length)
  }
})

test('tree trunks stay registered through the detail fade and every crown fits its baked tile',async()=>{
  const data=await binary('grove')
  const count=data.readUInt32LE(4)
  assert.equal(count,2*sheets.length)
  let cursor=8
  for(let i=0;i<sheets.length;i++){
    const [u,v,U,V,height,aspect]=sheets[i]
    assert.ok(u>=2/3&&u<U&&U<=1&&v>=0&&v<V&&V<=1)
    for(const [x,y,X,Y] of sheets.slice(0,i))assert.ok(X<u||x>U||Y<v||y>V)
    const trunk:number[][]=[]
    for(const detail of [0,1]){
      const vertices=data.readUInt32LE(cursor),indices=data.readUInt32LE(cursor+4)
      cursor+=8
      const value=(vertex:number,field:number)=>data.readFloatLE(cursor+40*vertex+4*field)
      // The first point of every trunk ring is independent of the
      // number of radial segments. It should coincide exactly at both LODs.
      const stride=detail?7:11
      for(let ring=0;ring<(i<3?8:10);ring++){
        const j=ring*stride
        assert.equal(value(j,9),84)
        const xyz=[0,1,2].map(k=>value(j,k))
        if(!detail)trunk.push(xyz)
        else assert.deepEqual(xyz,trunk[ring])
      }
      let top=0,left=0
      for(let j=0;j<vertices;j++){
        top=Math.max(top,value(j,1))
        left=Math.max(left,Math.abs(value(j,0)))
        const type=value(j,9),x=value(j,6)
        assert.ok(type===83?x<.5:type===84&&x>=.5&&x<2/3)
      }
      if(!detail){
        close(top,1)
        assert.ok(left*2<=height*aspect)
      }else assert.ok(Math.abs(top-1)<.04)
      cursor+=40*vertices+indices*2
    }
  }
  assert.equal(cursor,data.length)
})

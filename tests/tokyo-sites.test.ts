import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Mesh} from 'three'
import {Course} from '../src/tokyo/course'
import {roadEdge,sights} from '../src/tokyo/tour'
import {firstPhoto,eyePoint} from '../src/tokyo/lens'
import {Batch,type Materials} from '../src/tokyo/graphics/batch'
import {decodeLandscape} from '../src/tokyo/graphics/landscape'
import {lanterns,lanternRows} from '../src/tokyo/graphics/lanterns'
import type {Seed,Specimen} from '../src/tokyo/graphics/grove'
import {PropLibrary} from '../src/tokyo/graphics/props'
import {attractions} from '../src/tokyo/graphics/locations'
import {bayPose,bayDepth,bayFloor,service,workshop} from '../src/tokyo/graphics/locations/workshop'
import {Site} from '../src/tokyo/graphics/locations/site'

const track=new Course('pass')
const read=(id:string)=>gunzipSync(readFileSync(new URL('../src/tokyo/media/world/'+id+'.bin',import.meta.url)))
const data=Uint8Array.from(read('props')).buffer
const props=new PropLibrary(data)
const baked=read('workshop')
const dem=Buffer.from(decodeLandscape(Uint8Array.from(read('caldera')).buffer))
const grid=new Int16Array(1665*1665)
for(let j=0;j<grid.length;j++)grid[j]=dem.readInt16LE(28+2*j)+(j%1665?grid[j-1]:0)
function height(x:number,z:number){
  return .02*grid[Math.round((z+2320)/2)*1665+Math.round((x+560)/2)]
}
const land={height,workshop:baked,props}

test('Festival spans leave the roadway and parking bays clear and keep a 4.5 m overhead envelope',()=>{
  const batch=new Batch()
  lanterns(batch,track,2)
  assert.equal(batch.count,0)
  assert.equal(new Set(lanternRows).size,lanternRows.length)
  for(const s of lanternRows){
    assert.equal(s%2,0)
    const b=new Batch(),base=track.at(s)
    lanterns(b,track,s)
    const geom=(b.make({} as Materials).children[0] as Mesh).geometry
    const {position:p,tint,uv}=geom.attributes
    let paper=0
    for(let i=0;i<p.count;i++){
      const h=p.getY(i)-base.y
      const x=(p.getX(i)-base.x)*Math.cos(base.heading)+(p.getZ(i)-base.z)*Math.sin(base.heading)
      if(h<4.5)assert.ok(Math.abs(x)>roadEdge(s,Math.sign(x))+.3)
      if(tint.getW(i)!==156)continue
      paper++
      assert.ok(h>=4.5&&h<7.1)
      assert.ok(uv.getX(i)>=0&&uv.getX(i)<=1&&uv.getY(i)>=0&&uv.getY(i)<=1)
    }
    assert.ok(paper>=7*12*4)
    geom.dispose()
  }
})

test('Site assets have metric, indexed geometry with material tags and finite UVs',()=>{
  let triangles=0
  assert.equal(Object.keys(props.models).length,30)
  for(const m of Object.values(props.models)){
    for(const component of m.vertices)assert.ok(Number.isFinite(component))
    for(let i=0;i<m.vertices.length;i+=9){
      assert.ok(m.vertices[i+1]>=-1e-7) // float32 after re-centring the mesh
      assert.ok(m.vertices[i+6]>=0&&m.vertices[i+6]<=1)
      assert.ok(m.vertices[i+7]>=0&&m.vertices[i+7]<=.625)
      assert.ok([149,150].includes(m.vertices[i+8]))
    }
    triangles+=m.indices.length/3
  }
  assert.ok(triangles>30000)
  assert.throws(()=>new PropLibrary(data.slice(0,3)),/Truncated/)
  assert.throws(()=>new PropLibrary(data.slice(0,-11)),/prop/)
  const broken=data.slice(0)
  new DataView(broken).setUint32(4,0xffffffff,true)
  assert.throws(()=>new PropLibrary(broken),/prop/)
  const full=new Uint8Array(data.byteLength+2)
  full.set(new Uint8Array(data))
  assert.throws(()=>new PropLibrary(full.buffer),/size/)
})

test('The car rests at floor height, faces the open door and aligns with the lighting bake',()=>{
  const batch=new Batch()
  const site=new Site(batch,props,track,service,bayDepth,bayFloor)
  const a=bayPose(track),p=site.at(0,0,0),q=site.at(0,0,1)
  assert.deepEqual(p,[a.x,a.y,a.z])
  assert.equal(a.pitch,0)
  assert.ok(Math.abs(q[0]-a.x-Math.sin(a.heading))<1e-6)
  assert.ok(Math.abs(q[2]-a.z+Math.cos(a.heading))<1e-6)
  assert.ok(Math.hypot(p[0]-148.97438,p[1]-2.93582,p[2]-399.27738)<.0001)
  workshop(site)
  assert.equal(batch.count,baked.length)
  assert.throws(()=>batch.illuminate(0,baked.subarray(1)),/irradiance/)
  batch.illuminate(0,baked)
  const g=(batch.make({} as Materials).children[0] as Mesh).geometry
  const positions=g.attributes.position
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i)-p[0],z=positions.getZ(i)-p[2],y=positions.getY(i)-p[1]
    // Clear an envelope for the largest car plus a little room for yaw.
    if(y<.025||y>1.97)continue
    assert.ok(Math.abs(x*site.c+z*site.s)>1.272||Math.abs(z*site.c-x*site.s)>2.66)
  }
  g.dispose()
})

for(const place of sights.slice(1))test(place.id+' has an accessible roadside view, clear of the traffic lanes',()=>{
  const b=new Batch(),start=Math.floor(place.s/100)*100
  const trees:Seed[][]=[[],[],[],[]],plants:Specimen[][]=[[],[],[],[]]
  attractions(b,track,start,land,trees,plants)
  const g=(b.make({} as Materials).children[0] as Mesh).geometry
  const {position:p,normal:n,uv,tint}=g.attributes
  assert.ok(p.count>=1300)
  for(const a of [p,n,uv,tint]){
    assert.equal(a.count,p.count)
    for(const component of a.array)assert.ok(Number.isFinite(component))
  }
  assert.equal(g.index!.count%3,0)
  for(const j of g.index!.array)assert.ok(j<p.count)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    let station=place.s
    for(let j=0;j<3;j++){
      const a=track.at(station)
      station+=(x-a.x)*Math.sin(a.heading)-(z-a.z)*Math.cos(a.heading)
    }
    const a=track.at(station)
    const offset=place.side*((x-a.x)*Math.cos(a.heading)+(z-a.z)*Math.sin(a.heading))
    if(p.getY(i)<a.y-.1)continue
    if(offset<roadEdge(station,place.side)-.02)assert.fail('Geometry on asphalt at '+station+' x='+offset)
  }
  g.dispose()
  const x=place.side*7
  const shot=firstPhoto(track,place.s,x,0)
  assert.equal(shot.angle,place.view)
  const a=track.at(place.s,x)
  const eye=eyePoint(track,place.s,a,shot.angle,shot.radius,shot.height)
  assert.ok(Math.hypot(eye.x-a.x,eye.z-a.z)>5)
  assert.ok(eye.y>a.y+.41)
})

test('The Fuji lookout has an unobstructed near horizon on the summit bearing',()=>{
  const p=track.at(sights.find(s=>s.id==='fuji')!.s,-7)
  const az=Math.atan2(15347.8-p.x,16418.1-p.z)
  for(const bias of [-.13,0,.13]){
    for(let d=16;d<286;d+=2){
      const h=height(p.x+Math.sin(az+bias)*d,p.z+Math.cos(az+bias)*d)
      assert.ok(h<p.y+1.86+.049*d,'Hill at '+d+' m obscures the summit')
    }
  }
})

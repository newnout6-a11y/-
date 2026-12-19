/** Dump the identical road-side and garage model in bay coordinates for
 * the ray tracer. This export has no dependency on Vite or a DOM. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Mesh} from 'three'
import {Batch,type Materials} from '../../src/tokyo/graphics/batch'
import {Course} from '../../src/tokyo/course'
import {PropLibrary} from '../../src/tokyo/graphics/props'
import {Site} from '../../src/tokyo/graphics/locations/site'
import {service,bayDepth,bayFloor,workshop} from '../../src/tokyo/graphics/locations/workshop'

const bank=gunzipSync(readFileSync('src/tokyo/media/world/props.bin'))
const props=new PropLibrary(bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.length) as ArrayBuffer)
const road=new Course('pass')
const b=new Batch()
const site=new Site(b,props,road,service,bayDepth,bayFloor)
workshop(site)
const g=(b.make({} as Materials).children[0] as Mesh).geometry
const {position:p,normal:n,tint}=g.attributes
const points=new Float32Array(p.count*7)
const {origin:o,c,s}=site
for(let i=0;i<p.count;i++){
  const x=p.getX(i)-o.x,z=p.getZ(i)-o.z
  points.set([x*c+z*s,p.getY(i)-o.y,-x*s+z*c,
    n.getX(i)*c+n.getZ(i)*s,n.getY(i),-n.getX(i)*s+n.getZ(i)*c,tint.getW(i)],7*i)
}
const index=Uint32Array.from(g.index!.array)
const temp='output/reboot/temp/lighting/'
mkdirSync(temp,{recursive:true})
writeFileSync(temp+'shop.mesh',Buffer.concat([Buffer.from(Uint32Array.of(b.count,index.length/3).buffer),
  Buffer.from(points.buffer),Buffer.from(index.buffer)]))
console.log('Workshop',p.count,'points',index.length/3,'triangles')

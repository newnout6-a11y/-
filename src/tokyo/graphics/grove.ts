import {BufferGeometry, Group, Mesh} from 'three'
import {lap,ribbon} from '../hakone'
import {standLevels} from './standLevels'
import {startup} from '../loading'
import type {Approach} from './approach'
import {geometry,type Materials,type Shape} from './batch'
import {Stand,makeStand,type Model,type Seed,type Specimen} from './stand'
export type {Seed,Specimen} from './stand'
import templates from '../media/world/grove.bin?url'
import scans from '../media/world/wild.bin?url'
import stands from '../media/world/woodland.bin?url'

export function binary(source:string){return startup(readBinary(source))}
async function readBinary(source:string){
  const response=await fetch(source)
  if(!response.ok)throw new Error('Landscape fetch '+response.status)
  const bytes=await response.arrayBuffer()
  if(new Uint8Array(bytes)[0]!==31)return bytes
  const raw=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(raw).arrayBuffer()
}

const palette=[0xebe2c2,0xd4d9bd,0xdce9d6,0xfdedb2,0xd8cba2,0xf3e1a1,
  0xffab57,0xfda74a,0xf48045,0xffde65]

export class Nursery {
  readonly hills:BufferGeometry[]=[]
  readonly models:Model[]=[]
  readonly specimens:Model[]=[]
  static async load(){return new Nursery(...await Promise.all([binary(templates),binary(stands),binary(scans)]))}
  constructor(library:ArrayBuffer,records:ArrayBuffer,wild:ArrayBuffer){
    const bank=new DataView(wild)
    if(bank.getUint32(0,true)!==0x31304457||bank.getUint32(4,true)!==32)throw new Error('Roadside version')
    let a=8
    for(let i=0;i<32;i++){
      const n=bank.getUint32(a,true),k=bank.getUint32(a+4,true)
      a+=8
      const vertices=new Float32Array(wild,a,n*9);a+=n*36
      const indices=new Uint16Array(wild,a,k);a+=2*k+(k%2)*2
      this.specimens.push({vertices,indices})
    }
    if(a!==wild.byteLength)throw new Error('Roadside length')
    const m=new DataView(library)
    if(m.getUint32(0,true)!==0x31305247||m.getUint32(4,true)!==16)throw new Error('Grove version')
    let cursor=8
    for(let i=0;i<16;i++){
      const count=m.getUint32(cursor,true),size=m.getUint32(cursor+4,true)
      if(count>10000||size%6||size>60000)throw new Error('Tree dimensions')
      cursor+=8
      const vertices=new Float32Array(library,cursor,count*10);cursor+=count*40
      const indices=new Uint16Array(library,cursor,size);cursor+=size*2
      this.models.push({vertices,indices})
    }
    if(cursor!==library.byteLength)throw new Error('Grove length')
    const forest=new DataView(records)
    const ox=forest.getInt32(4,true),oz=forest.getInt32(8,true),size=forest.getUint32(12,true)
    if(forest.getUint32(0,true)!==0x31304754||16+12*size!==records.byteLength)throw new Error('Woodland version')
    const block=(i:number)=>Math.floor(forest.getUint16(i,true)/4480)+16*Math.floor(forest.getUint16(i+2,true)/4480)
    for(let first=16;first<records.byteLength;){
      let end=first
      const id=block(first)
      while(end<records.byteLength&&block(end)===id)end+=12
      const count=(end-first)/12
      const stand=new Stand(count*4,count*6)
      for(let j=first;j<end;j+=12){
        const x=ox+forest.getUint16(j,true)/16,z=oz+forest.getUint16(j+2,true)/16
        const y=forest.getUint16(j+4,true)*.02-341
        stand.far(x,y,z,forest.getUint8(j+6)*.1,forest.getUint8(j+7),palette[forest.getUint8(j+8)],
          forest.getUint8(j+9)*.005,forest.getUint8(j+10)/255,forest.getUint8(j+11)/255)
      }
      this.hills.push(geometry(stand))
      first=end
    }
  }
}

type Patch={
  seeds:Seed[];objects:Specimen[];meshes:Mesh[][];active:number;radius:number;staged:number
  pending:({value?:Shape[]}|undefined)[];reserve:number
}
export class RoadTrees {
  private sections=new Map<number,Patch>()
  constructor(private root:Group,private mat:Materials,private trees:Nursery,private approach:Approach){}
  set(s:number,seeds:Seed[],objects:Specimen[]){
    if(!seeds.length&&!objects.length)return
    const centre=ribbon[lap(s+12)]
    let radius=0
    for(const {p} of [...seeds,...objects])radius=Math.max(radius,Math.hypot(p[0]-centre.x,p[2]-centre.z))
    this.sections.set(s,{seeds,objects,meshes:[[],[],[]],active:0,radius:radius+7,pending:[],reserve:0,staged:0})
  }
  release(s:number){
    const p=this.sections.get(s)
    if(p)for(const meshes of p.meshes)this.drop(meshes)
    this.sections.delete(s)
  }
  private drop(meshes:Mesh[]){
    for(const mesh of meshes){mesh.geometry.dispose();mesh.removeFromParent()}
    meshes.length=0
  }
  private attach(meshes:Mesh[],data:Shape,mask:number){
    const mesh=new Mesh(geometry(data),this.mat.solid)
    mesh.layers.mask=mask
    meshes.push(mesh)
    this.root.add(mesh)
  }
  refresh(s:number){
    const eye=ribbon[Math.floor(lap(s))]
    let next:Mesh[]|undefined,shape:Shape|undefined,closest=Infinity
    for(const [start,patch] of this.sections){
      const centre=ribbon[lap(start+12)]
      const d=Math.hypot(centre.x-eye.x,centre.z-eye.z)
      // First prepare the data off-thread. Then transfer at most one part
      // per frame before the distance fade starts. A jump or a missing
      // worker always gets the full visible geometry on the current frame.
      const active=standLevels(d,patch.radius,patch.active)
      const staged=standLevels(d,patch.radius+19,patch.staged)&3
      const reserve=standLevels(d,patch.radius+34,patch.reserve)&3
      const changed=active^patch.active
      patch.reserve=reserve;patch.active=active;patch.staged=staged
      for(let i=0;i<3;i++){
        const mask=1<<i,meshes=patch.meshes[i]
        if(active&mask){
          if(!(changed&mask))continue
          if(i===2&&!patch.seeds.length&&!patch.objects.some(p=>p.id<=6))continue
          const parts=patch.pending[i]?.value??makeStand(this.trees,patch.seeds,patch.objects,i)
          patch.pending[i]={value:parts}
          const layers=1|(1<<(i<2?1:3))
          for(const mesh of meshes)mesh.layers.mask=layers
          while(meshes.length<parts.length)this.attach(meshes,parts[meshes.length],layers)
          continue
        }
        if(meshes.length){
          if(!(staged&mask))this.drop(meshes)
          else if(changed&mask)for(const mesh of meshes)mesh.layers.set(9)
        }
        if(!(reserve&mask)){
          patch.pending[i]=undefined
          continue
        }
        const job=patch.pending[i]??=this.approach.grow({seeds:patch.seeds,objects:patch.objects,detail:i})
        if(!(staged&mask)||!job.value||meshes.length>=job.value.length)continue
        const gap=d-patch.radius-(i===0?64:196)
        if(gap<closest){
          closest=gap
          next=meshes
          shape=job.value[meshes.length]
        }
      }
    }
    if(next&&shape)this.attach(next,shape,1<<9)
  }
  clear(){for(const s of this.sections.keys())this.release(s)}
}

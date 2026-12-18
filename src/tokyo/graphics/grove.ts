import {BufferAttribute, BufferGeometry, Group, Mesh} from 'three'
import {lap,ribbon} from '../hakone'
import {standLevels} from './standLevels'
import type {Materials, Point} from './batch'
import sheets from '../media/world/grove.json'
import templates from '../media/world/grove.bin?url'
import scans from '../media/world/wild.bin?url'
import stands from '../media/world/woodland.bin?url'

export async function binary(source:string){
  const response=await fetch(source)
  if(!response.ok)throw new Error('Landscape fetch '+response.status)
  const bytes=await response.arrayBuffer()
  if(new Uint8Array(bytes)[0]!==31)return bytes
  const raw=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(raw).arrayBuffer()
}

type Model={vertices:Float32Array;indices:Uint16Array}
export type Specimen={p:Point;scale:Point;angle:number;id:number;shade:number}
export type Seed={p:Point;h:number;angle:number;species:number;color:number;light:number;sun:number}
const palette=[0xebe2c2,0xd4d9bd,0xdce9d6,0xfdedb2,0xd8cba2,0xf3e1a1,
  0xffab57,0xfda74a,0xf48045,0xffde65]

// Use exactly-sized buffers, avoiding transient arrays of hundreds of
// thousands of JS numbers at each change of forest segment.
class Stand {
  readonly geometry=new BufferGeometry()
  readonly pos:Float32Array
  readonly n:Float32Array
  readonly uv:Float32Array
  readonly shade:Float32Array
  readonly indices:Uint32Array|Uint16Array
  offset=0
  index=0
  constructor(vertices:number,indices:number,private tier=0){
    this.pos=new Float32Array(vertices*3)
    this.n=new Float32Array(vertices*3)
    this.uv=new Float32Array(vertices*2)
    this.shade=new Float32Array(vertices*4)
    this.indices=vertices>65535?new Uint32Array(indices):new Uint16Array(indices)
    this.geometry.setAttribute('position',new BufferAttribute(this.pos,3))
    this.geometry.setAttribute('normal',new BufferAttribute(this.n,3))
    this.geometry.setAttribute('uv',new BufferAttribute(this.uv,2))
    this.geometry.setAttribute('tint',new BufferAttribute(this.shade,4))
    this.geometry.setIndex(new BufferAttribute(this.indices,1))
  }
  scan({vertices:v,indices:idx}:Model,{p,scale,angle,id,shade}:Specimen){
    const c=Math.cos(angle),s=Math.sin(angle)
    const [w,h,d]=scale
    const base=this.offset
    for(let i=0;i<v.length;i+=9){
      const k=this.offset++
      this.pos[3*k]=p[0]+v[i]*c*w-v[i+2]*s*d
      this.pos[3*k+1]=p[1]+v[i+1]*h
      this.pos[3*k+2]=p[2]+v[i]*s*w+v[i+2]*c*d
      this.n[3*k]=v[i+3]*c/w-v[i+5]*s/d
      this.n[3*k+1]=v[i+4]/h
      this.n[3*k+2]=v[i+3]*s/w+v[i+5]*c/d
      this.uv[2*k]=v[i+6]
      this.uv[2*k+1]=v[i+7]
      const light=shade*v[i+8]
      this.shade[4*k]=light*.984
      this.shade[4*k+1]=light
      this.shade[4*k+2]=light*.941
      this.shade[4*k+3]=(id<7?86:87)+this.tier
    }
    for(let i=0;i<idx.length;i++)this.indices[this.index++]=base+idx[i]
  }
  // Far views carry a signed horizontal displacement for cylindrical
  // alignment in the vertex shader. Roots remain fixed in world space.
  far(x:number,y:number,z:number,h:number,species:number,color:number,light:number,sun:number,shape:number){
    const [u,v,U,V,scale,aspect]=sheets[species]
    const span=h*scale
    const width=.5*span*aspect*(.773+shape*.468)
    const min=y+(h-span)*.5-.21
    const j=this.offset
    const r=(color>>16)*light/255,g=(color>>8&255)*light/255,b=(color&255)*light/255
    for(let i=0;i<4;i++){
      const k=j+i
      const right=(i===1||i===2)
      const upper=i>=2
      this.pos[3*k]=x;this.pos[3*k+1]=min+(upper?span:0);this.pos[3*k+2]=z
      this.n[3*k]=right?width:-width;this.n[3*k+1]=sun;this.n[3*k+2]=upper?1:0
      this.uv[2*k]=(right!==(shape>.5))?U:u
      this.uv[2*k+1]=upper?v:V
      this.shade[4*k]=r;this.shade[4*k+1]=g;this.shade[4*k+2]=b;this.shade[4*k+3]=85+this.tier
    }
    const l=this.index
    this.indices[l]=j;this.indices[l+1]=j+1;this.indices[l+2]=j+2
    this.indices[l+3]=j;this.indices[l+4]=j+2;this.indices[l+5]=j+3
    this.index+=6;this.offset+=4
  }
  near({vertices:v,indices:idx}:Model,{p,h,angle,color,light,sun}:Seed){
    const c=Math.cos(angle),s=Math.sin(angle)
    const r=(color>>16)/255,g=(color>>8&255)/255,b=(color&255)/255
    const width=h*(1.+.147*Math.sin(angle*7.319))
    const base=this.offset
    for(let i=0;i<v.length;i+=10){
      const k=this.offset++
      this.pos[3*k]=p[0]+(v[i]*c-v[i+2]*s)*width
      this.pos[3*k+1]=p[1]+v[i+1]*h
      this.pos[3*k+2]=p[2]+(v[i]*s+v[i+2]*c)*width
      this.n[3*k]=v[i+3]*c-v[i+5]*s
      this.n[3*k+1]=v[i+4]
      this.n[3*k+2]=v[i+3]*s+v[i+5]*c
      this.uv[2*k]=v[i+6]
      this.uv[2*k+1]=v[i+7]
      const f=light*(.78+.22*sun)*v[i+8],bark=v[i+9]===84
      this.shade[4*k]=f*(bark?.93:r)
      this.shade[4*k+1]=f*(bark?.87:g)
      this.shade[4*k+2]=f*(bark?.82:b)
      this.shade[4*k+3]=v[i+9]+this.tier
    }
    for(let i=0;i<idx.length;i++)this.indices[this.index++]=base+idx[i]
  }
}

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
      this.hills.push(stand.geometry)
      first=end
    }
  }
  batch(seeds:Seed[],objects:Specimen[],detail:number){
    const model=(tree:Seed)=>this.models[2*tree.species+detail]
    const vertices=seeds.reduce((a,p)=>a+(detail===2?4:model(p).vertices.length/10),0)
    const indices=seeds.reduce((a,p)=>a+(detail===2?6:model(p).indices.length),0)
    const scans=objects.filter(p=>detail<2||p.id<=6)
    const scan=(p:Specimen)=>this.specimens[2*p.id+Math.min(detail,1)]
    const stand=new Stand(vertices+scans.reduce((a,p)=>a+scan(p).vertices.length/9,0),
      indices+scans.reduce((a,p)=>a+scan(p).indices.length,0),(detail+1)*.125)
    for(const p of scans)stand.scan(scan(p),p)
    for(const tree of seeds){
      if(detail===2)stand.far(...tree.p,tree.h,tree.species,tree.color,tree.light,tree.sun,tree.angle/(Math.PI*2))
      else stand.near(model(tree),tree)
    }
    return stand.geometry
  }
}

type Patch={seeds:Seed[];objects:Specimen[];meshes:(Mesh|undefined)[];active:number;radius:number}
export class RoadTrees {
  private sections=new Map<number,Patch>()
  constructor(private root:Group,private mat:Materials,private trees:Nursery){}
  set(s:number,seeds:Seed[],objects:Specimen[]){
    if(!seeds.length&&!objects.length)return
    const centre=ribbon[lap(s+12)]
    let radius=0
    for(const {p} of [...seeds,...objects])radius=Math.max(radius,Math.hypot(p[0]-centre.x,p[2]-centre.z))
    this.sections.set(s,{seeds,objects,meshes:[],active:0,radius:radius+7})
  }
  release(s:number){
    const p=this.sections.get(s)
    if(p)for(const mesh of p.meshes)if(mesh){mesh.geometry.dispose();mesh.removeFromParent()}
    this.sections.delete(s)
  }
  refresh(s:number){
    const eye=ribbon[Math.floor(lap(s))]
    for(const [start,patch] of this.sections){
      const centre=ribbon[lap(start+12)]
      const d=Math.hypot(centre.x-eye.x,centre.z-eye.z)
      const active=standLevels(d,patch.radius,patch.active)
      if(patch.active===active)continue
      patch.active=active
      for(let i=0;i<3;i++){
        const mesh=patch.meshes[i]
        if(!(active&(1<<i))){
          if(mesh){mesh.geometry.dispose();mesh.removeFromParent();patch.meshes[i]=undefined}
        }else if(!mesh){
          if(i===2&&!patch.seeds.length&&!patch.objects.some(p=>p.id<=6))continue
          const draw=new Mesh(this.trees.batch(patch.seeds,patch.objects,i),this.mat.solid)
          draw.layers.enable(i<2?1:3)
          patch.meshes[i]=draw
          this.root.add(draw)
        }
      }
    }
  }
  clear(){for(const s of this.sections.keys())this.release(s)}
}

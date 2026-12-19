import type {Point,Shape} from './batch'
import sheets from '../media/world/grove.json'

export type Model={vertices:Float32Array;indices:Uint16Array}
export type Specimen={p:Point;scale:Point;angle:number;id:number;shade:number}
export type Seed={p:Point;h:number;angle:number;species:number;color:number;light:number;sun:number}
// Use exactly-sized buffers, avoiding transient arrays of hundreds of
// thousands of JS numbers at each change of forest segment.
export class Stand implements Shape {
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

export type Models={models:Model[];specimens:Model[]}

function part(library:Models,seeds:Seed[],objects:Specimen[],detail:number):Shape{
  const model=(tree:Seed)=>library.models[2*tree.species+detail]
  const vertices=seeds.reduce((a,p)=>a+(detail===2?4:model(p).vertices.length/10),0)
  const indices=seeds.reduce((a,p)=>a+(detail===2?6:model(p).indices.length),0)
  const scans=objects.filter(p=>detail<2||p.id<=6)
  const scan=(p:Specimen)=>library.specimens[2*p.id+Math.min(detail,1)]
  const stand=new Stand(vertices+scans.reduce((a,p)=>a+scan(p).vertices.length/9,0),
    indices+scans.reduce((a,p)=>a+scan(p).indices.length,0),(detail+1)*.125)
  for(const p of scans)stand.scan(scan(p),p)
  for(const tree of seeds){
    if(detail===2)stand.far(...tree.p,tree.h,tree.species,tree.color,tree.light,tree.sun,tree.angle/(Math.PI*2))
    else stand.near(model(tree),tree)
  }
  return stand
}

// The waterfall and the tea garden are particularly dense. Keep each
// individual upload small enough for 16-bit indices without cutting a tree.
export function makeStand(library:Models,seeds:Seed[],objects:Specimen[],detail:number):Shape[]{
  if(detail===2)return [part(library,seeds,objects,detail)]
  const sections:Shape[]=[]
  let trees:Seed[]=[],scans:Specimen[]=[],count=0
  const flush=()=>{
    if(count)sections.push(part(library,trees,scans,detail))
    trees=[];scans=[];count=0
  }
  for(const item of objects){
    const n=library.specimens[item.id*2+detail].vertices.length/9
    if(count+n>53000)flush()
    count+=n;scans.push(item)
  }
  for(const tree of seeds){
    const n=library.models[tree.species*2+detail].vertices.length/10
    if(count+n>53000)flush()
    count+=n;trees.push(tree)
  }
  flush()
  return sections
}

import { BufferAttribute, BufferGeometry, Mesh, Points, Group, Vector3 } from 'three'
import type { ItemMesh } from './props'
import type { Materials } from './materials'
export type { Materials } from './materials'

export type Point=[number,number,number]
export type Shape={
  pos:Float32Array;n:Float32Array;uv:Float32Array;shade:Float32Array;indices:Uint16Array|Uint32Array
}
export type PackedBatch=Shape&{bulbs:Float32Array;radiance:Float32Array}
export function geometry(shape:Shape){
  const geo=new BufferGeometry()
  geo.setAttribute('position',new BufferAttribute(shape.pos,3))
  geo.setAttribute('normal',new BufferAttribute(shape.n,3))
  geo.setAttribute('uv',new BufferAttribute(shape.uv,2))
  geo.setAttribute('tint',new BufferAttribute(shape.shade,4))
  geo.setIndex(new BufferAttribute(shape.indices,1))
  return geo
}
export function point(p:{x:number,y:number,z:number},lift=0):Point {return [p.x,p.y+lift,p.z]}
const up = new Vector3(0,1,0)
const a=new Vector3(), b=new Vector3(), tangent=new Vector3(), bitangent=new Vector3()

/** Static spans become one indexed draw plus one additive light draw. The
 * shader chooses an atlas cell and repeat count from each face's own UVs. */
export class Batch {
  private p:number[]=[]
  private n:number[]=[]
  private uv:number[]=[]
  private color:number[]=[]
  private index:number[]=[]
  private bulbs:number[]=[]
  private radiance:number[]=[]

  get count(){return this.p.length/3}
  /** Vertex irradiance for a specific structure. Large receiving surfaces
   * additionally use a texel bake in the unused region of the prop atlas. */
  illuminate(first:number,values:Uint8Array){
    if(values.length!==this.count-first)throw new Error('Workshop mesh and irradiance differ')
    for(let i=0;i<values.length;i++){
      const factor=values[i]/196,j=4*(first+i)
      this.color[j]*=factor;this.color[j+1]*=factor;this.color[j+2]*=factor
    }
  }
  mesh({vertices:v,indices}:ItemMesh,[x,y,z]:Point,angle:number,scale=1,tilt=0,level=1){
    const start=this.p.length/3
    const c=Math.cos(angle),s=Math.sin(angle),u=Math.cos(tilt),t=Math.sin(tilt)
    for(let i=0;i<v.length;i+=9){
      const z0=v[i+2]*u+v[i+1]*t,nz=v[i+5]*u+v[i+4]*t
      this.p.push(x+(v[i]*c-z0*s)*scale,y+(v[i+1]*u-v[i+2]*t)*scale,z+(v[i]*s+z0*c)*scale)
      this.n.push(v[i+3]*c-nz*s,v[i+4]*u-v[i+5]*t,v[i+3]*s+nz*c)
      this.uv.push(v[i+6],v[i+7])
      this.color.push(level,level,level,v[i+8])
    }
    for(const index of indices)this.index.push(start+index)
  }
  lamp(pos:Point,color:number,size:number,power=1){
    this.bulbs.push(...pos)
    this.radiance.push(((color>>16)&255)*power/255,((color>>8)&255)*power/255,(color&255)*power/255,size)
  }
  face(p:Point,q:Point,r:Point,s:Point,color:number,tex=14,u=1,v=1,power=1,st?:number[]){
    const base=this.p.length/3
    const norm=a.set(q[0]-p[0],q[1]-p[1],q[2]-p[2])
      .cross(b.set(r[0]-p[0],r[1]-p[1],r[2]-p[2])).normalize()
    this.p.push(...p,...q,...r,...s)
    for(let i=0;i<4;i++){
      this.n.push(norm.x,norm.y,norm.z)
      this.color.push(((color>>16)&255)*power/255,((color>>8)&255)*power/255,(color&255)*power/255,tex)
    }
    if(st)this.uv.push(...st)
    else this.uv.push(0,v,u,v,u,0,0,0)
    this.index.push(base,base+1,base+2,base,base+2,base+3)
  }
  box([x,y,z]:Point,w:number,h:number,d:number,color:number,angle=0,tex=14,scale=5,power=1,front?:number){
    const c=Math.cos(angle)*.5,s=Math.sin(angle)*.5
    const corner=(i:number,j:number,k:number):Point=>[x+c*i*w-s*k*d,y+j*h*.5,z+s*i*w+c*k*d]
    const p=corner(-1,-1,1),q=corner(1,-1,1),r=corner(1,-1,-1),t=corner(-1,-1,-1)
    const P=corner(-1,1,1),Q=corner(1,1,1),R=corner(1,1,-1),T=corner(-1,1,-1)
    const u=w/scale,v=h/scale,k=d/scale
    if(front===undefined)this.face(p,q,Q,P,color,tex,u,v,power)
    else this.face(p,q,Q,P,0xffffff,front,1,1,power)
    this.face(q,r,R,Q,color,tex,k,v,power)
    this.face(r,t,T,R,color,tex,u,v,power)
    this.face(t,p,P,T,color,tex,k,v,power)
    this.face(P,Q,R,T,color,tex<8?10:tex,u,k,power)
    this.face(t,r,q,p,color,tex<8?10:tex,u,k,power)
  }
  // A slender rectangular tube between two arbitrary points.
  bar(from:Point,to:Point,width:number,color:number,tex=14,level=1){
    const axis=a.set(to[0]-from[0],to[1]-from[1],to[2]-from[2]).normalize()
    tangent.copy(axis).cross(up)
    if(tangent.lengthSq()<1e-5)tangent.set(1,0,0)
    tangent.normalize().multiplyScalar(width*.5)
    bitangent.crossVectors(axis,tangent)
    const x=tangent,z=bitangent
    const end=([u,v,w]:Point,i:number,j:number):Point=>[u+x.x*i+z.x*j,v+x.y*i+z.y*j,w+x.z*i+z.z*j]
    const e=[end(from,1,1),end(from,-1,1),end(from,-1,-1),end(from,1,-1)]
    const f=[end(to,1,1),end(to,-1,1),end(to,-1,-1),end(to,1,-1)]
    for(let i=0;i<4;i++) this.face(e[i],e[(i+1)%4],f[(i+1)%4],f[i],color,tex,1,1,level)
  }
  tube(from:Point,to:Point,radius:number,color:number,sides=8,tex=14,endRadius=radius){
    const axis=a.set(to[0]-from[0],to[1]-from[1],to[2]-from[2]).normalize()
    tangent.copy(axis).cross(up)
    if(tangent.lengthSq()<1e-5)tangent.set(1,0,0)
    tangent.normalize()
    bitangent.crossVectors(axis,tangent)
    const ring=([x,y,z]:Point,i:number,r:number):Point=>{
      const f=i*Math.PI*2/sides,u=Math.cos(f)*r,w=Math.sin(f)*r
      return [x+tangent.x*u+bitangent.x*w,y+tangent.y*u+bitangent.y*w,z+tangent.z*u+bitangent.z*w]
    }
    for(let i=0;i<sides;i++){
      const p=ring(from,i,radius),q=ring(from,i+1,radius)
      const r=ring(to,i+1,endRadius),s=ring(to,i,endRadius)
      this.face(p,q,r,s,color,tex,1/sides,1)
    }
  }
  sign([x,y,z]:Point,angle:number,width:number,height:number,id:number,power=1){
    const dx=Math.cos(angle)*width*.5,dz=Math.sin(angle)*width*.5
    this.face([x-dx,y-height*.5,z-dz],[x+dx,y-height*.5,z+dz],
      [x+dx,y+height*.5,z+dz],[x-dx,y+height*.5,z-dz],0xffffff,16+id,1,1,power)
  }
  pack():PackedBatch{
    return {pos:new Float32Array(this.p),n:new Float32Array(this.n),uv:new Float32Array(this.uv),
      shade:new Float32Array(this.color),indices:this.count>65535?new Uint32Array(this.index):new Uint16Array(this.index),
      bulbs:new Float32Array(this.bulbs),radiance:new Float32Array(this.radiance)}
  }
  make(materials:Materials,moving=false){return Batch.mount(this.pack(),materials,moving)}
  static mount(data:PackedBatch,materials:Materials,moving=false){
    const g=new Group()
    if(data.pos.length){
      const mesh=new Mesh(geometry(data),materials.solid)
      if(!moving)mesh.layers.enable(1)
      g.add(mesh)
    }
    if(data.bulbs.length){
      const geo=new BufferGeometry()
      geo.setAttribute('position',new BufferAttribute(data.bulbs,3))
      geo.setAttribute('bulb',new BufferAttribute(data.radiance,4))
      const dots=new Points(geo,materials.halos)
      dots.renderOrder=5
      g.add(dots)
    }
    return g
  }
}

import {BufferAttribute,BufferGeometry,Group,Mesh,type ShaderMaterial} from 'three'
import {Batch,type Materials} from './batch'
import {binary,Nursery} from './grove'
import {clamp} from '../course'
import {PropLibrary} from './props'
import irradiance from '../media/world/workshop.bin?url'
import decorations from '../media/world/props.bin?url'
import source from '../media/world/caldera.bin?url'

export const lakeLevel=-81.85
export class Caldera {
  private elevation:Int16Array
  private size:number
  private x:number
  private z:number
  private step:number
  readonly blocks:BufferGeometry[]=[]
  readonly ranges:BufferGeometry[]=[]
  constructor(raw:ArrayBuffer,readonly trees:Nursery,readonly props:PropLibrary,readonly workshop:Uint8Array){
    const view=new DataView(raw)
    let at=0
    const u32=()=>{const value=view.getUint32(at,true);at+=4;return value}
    if(u32()!==0x32304754)throw new Error('Landscape version')
    this.x=u32()|0;this.z=u32()|0;this.step=u32()
    const n=this.size=u32(),near=u32(),distant=u32()
    if(n<1||n>3073||near+distant>300)throw new Error('Landscape dimensions')
    const heights=this.elevation=new Int16Array(n*n)
    for(let j=0;j<n;j++){
      let h=0
      for(let i=0;i<n;i++){
        h+=view.getInt16(at,true);at+=2
        heights[j*n+i]=h
      }
    }
    for(let k=0;k<near+distant;k++){
      const vertices=u32(),count=u32()
      if(vertices>500000||count>3000000||count%3!==0)throw new Error('Landscape block')
      const positions=new Float32Array(vertices*3),normals=new Int8Array(vertices*3)
      const tint=new Float32Array(vertices*4),exposure=new Uint8Array(vertices*2)
      const land=k<near
      for(let i=0;i<vertices;i++){
        for(let j=0;j<3;j++){
          positions[3*i+j]=view.getFloat32(at+4*j,true)
          normals[3*i+j]=view.getUint8(at+12+j)-128
          tint[4*i+j]=view.getUint8(at+15+j)/255
        }
        tint[4*i+3]=land?80:81
        exposure[2*i]=view.getUint8(at+18)
        exposure[2*i+1]=view.getUint8(at+19)
        at+=20
      }
      const indices=vertices<65536?new Uint16Array(count):new Uint32Array(count)
      for(let i=0;i<count;i++){
        indices[i]=vertices<65536?view.getUint16(at,true):view.getUint32(at,true)
        at+=indices.BYTES_PER_ELEMENT
      }
      const block=new BufferGeometry()
      block.setAttribute('position',new BufferAttribute(positions,3))
      block.setAttribute('normal',new BufferAttribute(normals,3,true))
      block.setAttribute('tint',new BufferAttribute(tint,4))
      block.setAttribute('uv',new BufferAttribute(exposure,2,true))
      block.setIndex(new BufferAttribute(indices,1))
      block.computeBoundingBox()
      ;(land?this.blocks:this.ranges).push(block)
    }
    if(at!==raw.byteLength)throw new Error('Landscape length')
  }
  height(x:number,z:number){
    const n=this.size,px=clamp((x-this.x)/this.step,0,n-1.001),pz=clamp((z-this.z)/this.step,0,n-1.001)
    const ix=Math.floor(px),iz=Math.floor(pz),u=px-ix,v=pz-iz
    const a=this.elevation,k=iz*n+ix
    return ((a[k]*(1-u)+a[k+1]*u)*(1-v)+(a[k+n]*(1-u)+a[k+n+1]*u)*v)*.02
  }
  attach(parent:Group,materials:Materials){
    const group=new Group()
    const mesh=(block:BufferGeometry,m:ShaderMaterial)=>{
      const span=new Mesh(block,m)
      // The baked ranges receive lighting but do not enter the local shadow map.
      span.layers.enable(3)
      group.add(span)
    }
    for(const g of this.ranges)mesh(g,materials.solid)
    for(const g of this.blocks)mesh(g,materials.solid)
    for(const g of this.trees.hills)mesh(g,materials.solid)
    parent.add(group)
    const lake=new Batch()
    const n=lakeLevel
    lake.face([255,n,-87],[1834,n,-87],[1834,n,-1742],[255,n,-1742],0x314646,82)
    const water=lake.make(materials)
    water.traverse(o=>{if(o instanceof Mesh){o.layers.set(0);o.layers.enable(5)}})
    parent.add(water)
    return ()=>{
      water.traverse(o=>{if(o instanceof Mesh)o.geometry.dispose()})
      water.removeFromParent()
      for(const o of group.children)if(o instanceof Mesh)o.geometry.dispose()
      group.removeFromParent()
    }
  }
}
let ongoing:Promise<Caldera>|undefined
export async function highlands(){
  if(!ongoing)ongoing=(async()=>{
    const [data,trees,props,lit]=await Promise.all([binary(source),Nursery.load(),binary(decorations),binary(irradiance)])
    return new Caldera(data,trees,new PropLibrary(props),new Uint8Array(lit))
  })().catch(reason=>{ongoing=undefined;throw reason})
  return ongoing
}

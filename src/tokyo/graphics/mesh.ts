import {BufferAttribute,type BufferGeometry} from 'three'

const quad=[0,1,2,0,2,3]
const unit=[0,0,1,0,1,1,0,1]

export function uploadMesh(g:BufferGeometry,index:number,base:number,heap:Float32Array,ints:Uint32Array,points:boolean){
  const fields=g.attributes
  const {position:p,normal:n,uv}=fields
  const data=fields.tint||fields.color||fields.bulb||fields.effect||fields.kind
  const vertices=p.count, copies=points?4:1
  // Roadside draws dominate new geometry. Their four tightly packed
  // attributes can be copied without virtual getters or format conversion.
  if(!points&&p instanceof BufferAttribute&&n instanceof BufferAttribute&&
    uv instanceof BufferAttribute&&data instanceof BufferAttribute&&
    p.itemSize===3&&n.itemSize===3&&uv.itemSize===2&&data.itemSize===4&&
    p.array instanceof Float32Array&&n.array instanceof Float32Array&&
    uv.array instanceof Float32Array&&data.array instanceof Float32Array){
    const pos=p.array,norm=n.array,st=uv.array,tint=data.array
    for(let i=0,k=base;i<vertices;i++,k+=12){
      heap[k]=pos[3*i];heap[k+1]=pos[3*i+1];heap[k+2]=pos[3*i+2]
      heap[k+3]=norm[3*i];heap[k+4]=norm[3*i+1];heap[k+5]=norm[3*i+2]
      heap[k+6]=st[2*i];heap[k+7]=st[2*i+1]
      heap[k+8]=tint[4*i];heap[k+9]=tint[4*i+1];heap[k+10]=tint[4*i+2];heap[k+11]=tint[4*i+3]
    }
  }else for(let i=0;i<vertices;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    const dx=n?.getX(i)??0,dy=n?.getY(i)??1,dz=n?.getZ(i)??0
    const r=data?.getX(i)??0, green=data?.itemSize>1?data.getY(i):0
    const b=data?.itemSize>2?data.getZ(i):0,a=data?.itemSize>3?data.getW(i):0
    for(let j=0;j<copies;j++){
      const k=base+12*(i*copies+j)
      heap[k]=x;heap[k+1]=y;heap[k+2]=z
      heap[k+3]=dx;heap[k+4]=dy;heap[k+5]=dz
      heap[k+6]=points?unit[2*j]:uv?.getX(i)??0
      heap[k+7]=points?unit[2*j+1]:uv?.getY(i)??0
      heap[k+8]=r;heap[k+9]=green;heap[k+10]=b;heap[k+11]=a
    }
  }
  if(index<0)return // already resident on the GPU
  if(points){
    for(let i=0;i<vertices;i++)for(let j=0;j<6;j++)ints[index+6*i+j]=4*i+quad[j]
  }else if(g.index)ints.set(g.index.array,index)
  else for(let i=0;i<vertices;i++)ints[index+i]=i
}

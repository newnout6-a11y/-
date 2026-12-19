import {BufferAttribute,BufferGeometry,DoubleSide,DynamicDrawUsage,Mesh,ShaderMaterial} from 'three'
import type {Drive} from '../drive'
import {clamp} from '../course'

const {cos,sin,hypot}=Math
const slots=384
const lastContact=()=>({x:0,y:0,z:0,dx:0,dz:0,density:0})

/** A single rolling mesh shared by the four contact patches. Distances are
 * measured at the patch, so a locked tyre still draws along its actual path. */
export class TyreMarks {
  private readonly previous=Array.from({length:4},lastContact)
  private readonly points=new BufferAttribute(new Float32Array(slots*12),3).setUsage(DynamicDrawUsage)
  private readonly density=new BufferAttribute(new Float32Array(slots*4),1).setUsage(DynamicDrawUsage)
  private readonly uv=new BufferAttribute(new Float32Array(slots*8),2).setUsage(DynamicDrawUsage)
  readonly object
  private cursor=0
  private drive?:Drive
  private generation=0
  constructor(){
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',this.points)
    geometry.setAttribute('tint',this.density)
    geometry.setAttribute('uv',this.uv)
    const indices:number[]=[]
    for(let i=0;i<slots;i++){
      const j=i*4
      indices.push(j,j+1,j+2,j+2,j+1,j+3)
    }
    geometry.setIndex(indices)
    // The Unity renderer shares this translucent draw with contact shadows.
    const material=new ShaderMaterial({transparent:true,side:DoubleSide,depthWrite:false,
      uniforms:{},vertexShader:`
        attribute float tint;
        varying vec2 st;
        varying float ink;
        void main(){
          st=uv;
          ink=tint;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,fragmentShader:`
        varying vec2 st;
        varying float ink;
        void main(){
          float width=1.-smoothstep(.32,.5,abs(st.x-.5));
          float wear=.82+.18*sin(st.x*52.)*sin(.61*st.y+1.2);
          gl_FragColor=vec4(.009,.008,.012,.5*width*wear*ink);
        }`
    })
    this.object=new Mesh(geometry,material)
    this.object.name='tyre marks'
    this.object.frustumCulled=false
    this.object.visible=false
    this.object.renderOrder=1
  }
  update(d?:Drive){
    if(d!==this.drive){
      this.drive=d
      this.cursor=0
      this.points.array.fill(0)
      this.object.visible=false
      for(const p of this.previous)p.density=0
    }
    if(!d)return
    if(d.generation!==this.generation){
      this.generation=d.generation
      for(const p of this.previous)p.density=0
    }
    const c=d.motion
    const p=d.course.at(d.distance,d.offset)
    const a=p.heading+d.yaw
    const start=this.cursor
    for(let i=0;i<4;i++){
      const w=c.wheels[i],prev=this.previous[i]
      const density=clamp((w.heat-.14)*1.4,0,1)*(1-w.gravel)
      if(!density||d.speed<1||c.support<.12){prev.density=0;continue}
      const side=d.stats.axle[0]*(i%2?1:-1)
      const front=(i<2?c.tune.wheelbase:0)-d.stats.axle[1]
      const x=p.x+cos(a)*side+sin(a)*front
      const z=p.z+sin(a)*side-cos(a)*front
      const distance=hypot(x-prev.x,z-prev.z)
      if(prev.density&&distance<.46)continue
      const along=(front*cos(d.yaw)-side*sin(d.yaw))/Math.max(.55,1-p.bend*d.offset)
      const y=d.course.at(d.distance+along).y+.012
      const dx=cos(a+w.steer)*.126,dz=sin(a+w.steer)*.126
      if(prev.density&&distance<4.5){
        const j=(this.cursor++%slots)*4
        this.points.setXYZ(j,prev.x-prev.dx,prev.y,prev.z-prev.dz)
        this.points.setXYZ(j+1,prev.x+prev.dx,prev.y,prev.z+prev.dz)
        this.points.setXYZ(j+2,x-dx,y,z-dz)
        this.points.setXYZ(j+3,x+dx,y,z+dz)
        for(let k=0;k<4;k++){
          this.uv.setXY(j+k,k%2,d.odometer-(k<2?distance:0))
          this.density.setX(j+k,k<2?prev.density:density)
        }
      }
      prev.x=x;prev.y=y;prev.z=z;prev.dx=dx;prev.dz=dz;prev.density=density
    }
    if(this.cursor!==start){
      this.points.needsUpdate=this.density.needsUpdate=this.uv.needsUpdate=true
      this.object.visible=true
    }
  }
  dispose(){
    this.object.geometry.dispose()
    this.object.material.dispose()
    this.object.removeFromParent()
  }
}

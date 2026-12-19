import {BufferGeometry,BufferAttribute,DynamicDrawUsage,ShaderMaterial,Points} from 'three'
import type {Drive} from '../drive'
import type {Light} from './light'
import {Wake} from './wake'
import air from './air.glsl?raw'
import smoke from './smoke.glsl?raw'

export class Atmospherics {
  readonly object
  private wake=new Wake()
  constructor(light:Light){
    const g=new BufferGeometry()
    const dynamic=(data:Float32Array,width:number)=>new BufferAttribute(data,width).setUsage(DynamicDrawUsage)
    g.setAttribute('position',dynamic(this.wake.position,3))
    g.setAttribute('normal',dynamic(this.wake.shape,3))
    g.setAttribute('effect',dynamic(this.wake.effect,4))
    const mat=new ShaderMaterial({uniforms:light,transparent:true,depthWrite:false,
      vertexShader:`
        uniform float uPixels;
        attribute vec4 effect;
        varying vec4 particle;
        varying vec3 w;
        varying float clearance;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*p;
          w=position;
          clearance=normal.x;
          gl_PointSize=clamp(uPixels*.5*projectionMatrix[1][1]*effect.x/max(.1,-p.z),1.,256.);
          particle=effect;
          particle.y*=smoothstep(.74,2.16,-p.z);
        }`,
      fragmentShader:air+smoke+`
        varying vec4 particle;
        varying vec3 w;
        varying float clearance;
        void main(){
          gl_FragColor=puff(vec2(gl_PointCoord.x,1.-gl_PointCoord.y),particle,w,clearance);
        }`
    })
    this.object=new Points(g,mat)
    this.object.name='tyre smoke'
    this.object.frustumCulled=false
    this.object.renderOrder=6
  }
  update(t:number,d?:Drive){
    if(!d)this.wake.clear()
    else this.wake.update(t,d,d.course.at(d.distance,d.offset))
    this.object.visible=this.wake.count>0
    if(this.object.visible){
      const a=this.object.geometry.attributes
      a.position.needsUpdate=a.normal.needsUpdate=a.effect.needsUpdate=true
    }
  }
}

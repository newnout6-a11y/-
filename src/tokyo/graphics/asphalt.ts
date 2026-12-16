import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, DoubleSide } from 'three'
import type { Course } from '../course'
import type { Light } from './light'
import air from './air.glsl?raw'
import asphalt from './asphalt.glsl?raw'

export function pavement(course:Course, light:Light) {
  const {half,lane,lanes,length}=course.spec
  const pos:number[]=[],uv:number[]=[],bounds:number[]=[],idx:number[]=[]
  const loop=course.id==='pass'
  // Centre samples avoid affine shearing of paint markings through tighter bends.
  const cols=loop?5:lanes+1
  for(let s=loop?0:-364;s<=(loop?course.extent:length+420);s+=loop?1:2){
    const shape=[course.edge(s,-1),course.edge(s,1),course.at(s+5).bend]
    for(let i=0;i<cols;i++){
      const lateral=loop?[-course.edge(s,-1)-.08,-half+.29,0,half-.29,course.edge(s,1)+.08][i]:(half+.08)*(i/lanes*2-1)
      const p=course.at(s,lateral)
      const j=pos.length/3
      pos.push(p.x,p.y,p.z)
      uv.push(lateral,s)
      bounds.push(...shape)
      if(i>0&&j>=cols)idx.push(j-cols-1,j-cols,j,j-cols-1,j,j-1)
    }
  }
  const road=new BufferGeometry()
  road.setAttribute('position',new Float32BufferAttribute(pos,3))
  road.setAttribute('uv',new Float32BufferAttribute(uv,2))
  road.setAttribute('normal',new Float32BufferAttribute(bounds,3))
  road.setIndex(idx)
  return new Mesh(road,new ShaderMaterial({
    uniforms:{...light,uLane:{value:lane},uWidth:{value:half},uCount:{value:lanes},uFinish:{value:length}},
    vertexShader:`
    varying vec2 road;
    varying vec3 w,limits;
    void main(){
      w=position;
      road=uv;
      limits=normal;
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
    }`,fragmentShader:air+asphalt,side:DoubleSide
  }))
}

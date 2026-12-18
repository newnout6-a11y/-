import { Mesh, Group, ShaderMaterial, DoubleSide, FrontSide, BoxGeometry, TorusGeometry, Vector2, Vector4, PlaneGeometry,
  CanvasTexture, MeshBasicMaterial, SRGBColorSpace, BufferGeometry, BufferAttribute,
  Float32BufferAttribute, Points, NormalBlending, AdditiveBlending } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cars, fleet, wheels, type CarId, type Livery, type Vehicle } from '../cars'
import type { Frame } from '../course'
import type { Pose } from '../vehicle'
import { rgb, type Light } from './light'
import { vehicle, type CarAsset } from './assets'
import air from './air.glsl?raw'
import vertexShader from './auto.vert.glsl?raw'
import fragment from './auto.frag.glsl?raw'

const face:Record<CarId,[number,number,number]>={
  supra:[.49,.62,-1.976], r34:[.515,.649,-2.149],bmw:[.454,.57,-2.05],
  mustang:[.668,.658,-2.137],lada:[.527,.699,-2.056],italia:[.684,.616,-1.953]
}
const tail:Record<CarId,[number,number,number]>={
  supra:[.439,.81,2.147],r34:[.643,.847,2.207],bmw:[.56,.72,2.066],
  mustang:[.586,.81,2.315],lada:[.49,.676,2.052],italia:[.781,.884,2.075]
}
const plates:Record<CarId,[number,number,number]>={
  supra:[.555,2.259,.143],r34:[.592,2.349,.148],bmw:[.737,2.148,.138],
  mustang:[.575,2.413,.14],lada:[.681,2.027,.114],italia:[.614,2.258,.134]
}
const plateMap=new Map<CarId,CanvasTexture>()
function plateTexture(id:CarId){
  if(!plateMap.has(id)){
    const c=document.createElement('canvas')
    c.width=512;c.height=166
    const ctx=c.getContext('2d')!
    ctx.fillStyle='#141925';ctx.fillRect(0,0,512,166)
    ctx.fillStyle='#d5d9ca';ctx.fillRect(9,9,494,148)
    ctx.textAlign='center'
    ctx.fillStyle='#11332d'
    ctx.font='bold 30px "Yu Gothic",sans-serif'
    ctx.fillText('品 川   3 0 '+fleet.indexOf(id),256,47)
    ctx.font='900 104px sans-serif'
    ctx.fillText(['80-94','34-00','36-95','50-19','21-07','45-80'][fleet.indexOf(id)],277,140)
    ctx.font='bold 43px sans-serif';ctx.fillText('た',67,122)
    for(const x of [55,453]){
      ctx.fillStyle='#414743';ctx.beginPath();ctx.arc(x,34,9,0,Math.PI*2);ctx.fill()
    }
    const t=new CanvasTexture(c)
    t.colorSpace=SRGBColorSpace
    plateMap.set(id,t)
  }
  return plateMap.get(id)!
}
const sheet=new PlaneGeometry(1,1)
const shadows=new ShaderMaterial({
  transparent:true,blending:NormalBlending,depthWrite:false,
  vertexShader:`varying vec2 st;
  void main(){
    st=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`,
  fragmentShader:`varying vec2 st;
  void main(){
    vec2 p=max(vec2(0.),abs(st-.5)-vec2(.239,.316));
    gl_FragColor=vec4(0.,.002,.013,.86*(1.-smoothstep(.0,.174,length(p))));
  }`
})

function flares(id:CarId,light:Light,motion:Vector4) {
  const geo=new BufferGeometry()
  const pos:number[]=[],type:number[]=[]
  for(const side of [-1,1]){
    const [x,y,z]=face[id], [u,v,w]=tail[id]
    const rearSignal=id==='r34'?[.448,.823,2.244]:[u+.067,v,w-.03]
    const frontSignal=id==='r34'?[.617,.462,-2.179]:[x+.14,y-.025,z+.035]
    pos.push(side*x,y,z,side*u,v,w,side*frontSignal[0],frontSignal[1],frontSignal[2],
      side*rearSignal[0],rearSignal[1],rearSignal[2])
    type.push(0,1,2,3)
  }
  geo.setAttribute('position',new Float32BufferAttribute(pos,3))
  geo.setAttribute('kind',new Float32BufferAttribute(type,1))
  const mat=new ShaderMaterial({
    uniforms:{...light,motion:{value:motion}},
    transparent:true,blending:AdditiveBlending,depthWrite:false,
    vertexShader:`
    uniform vec4 motion,uLamps;
    uniform float uPixels;
    uniform int uPhase;
    attribute float kind;
    varying vec3 tint;
    void main(){
      bool back=kind==1.||kind==3.;
      vec3 d=mat3(modelMatrix)*vec3(0.,0.,back?1.:-1.);
      vec3 world=(modelMatrix*vec4(position,1.)).xyz;
      vec3 toEye=normalize(cameraPosition-world);
      float focus=smoothstep(.17,.93,dot(d,toEye));
      vec4 v=modelViewMatrix*vec4(position,1.);
      float size=(back?.39:.56);
      if(kind>1.)size=.31;
      gl_Position=projectionMatrix*v;
      gl_Position.z-=.003;
      gl_PointSize=clamp(size*uPixels*projectionMatrix[1][1]*.5/max(1.,-v.z),1.,300.);
      tint=back?vec3(1.,.041,.016)*(.054+motion.z*.53):
        vec3(.79,.89,1.)*uLamps.x*.46;
      if(kind>1.)tint=vec3(1.,.44,.025)*(motion.w*position.x>.01?1.:0.);
      tint*=focus;
    }`,
    fragmentShader:`
    varying vec3 tint;
    void main(){
      vec2 p=gl_PointCoord-.5;
      float l=length(p);
      float k=pow(max(0.,1.-l*2.),4.)*.5+1.55*exp(-l*l*560.);
      k+=.123*exp(-abs(p.y)*178.-abs(p.x)*6.);
      gl_FragColor=vec4(k*tint,1.);
    }`
  })
  const lights=new Points(geo,mat)
  lights.renderOrder=7
  return lights
}

const alternate=new Map<CarId,BufferGeometry>()
// A wheel-only draw uses the same local axles and material tags as the car.
function sixSpoke(id:CarId,base:CarAsset,r34:CarAsset) {
  if(alternate.has(id))return alternate.get(id)!
  const source=r34.g, attrs=source.attributes
  const index=source.index!.array
  const ids:number[]=[],p:number[]=[],norm:number[]=[],tags:number[]=[]
  const used=new Map<number,number>()
  const v=attrs.position,n=attrs.normal,c=attrs.color
  for(let k=0;k<index.length;k++){
    const i=index[k]
    const hub=Math.round(c.getY(i)*255/32)
    if(!hub)continue
    if(!used.has(i)){
      used.set(i,p.length/3)
      const side=hub%2?-1:1,axle=hub<3?0:1
      const ratio=base.hubs[3]/r34.hubs[3]
      p.push((v.getX(i)-side*r34.hubs[2])*ratio+side*base.hubs[2],v.getY(i)*ratio,
        (v.getZ(i)-r34.hubs[axle])*ratio+base.hubs[axle])
      norm.push(n.getX(i),n.getY(i),n.getZ(i))
      tags.push(c.getX(i),c.getY(i),c.getZ(i),0)
    }
    ids.push(used.get(i)!)
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(p,3))
  g.setAttribute('normal',new Float32BufferAttribute(norm,3))
  g.setAttribute('color',new Float32BufferAttribute(tags,4))
  g.setAttribute('uv',new BufferAttribute(new Float32Array(p.length/3*2),2))
  g.setIndex(ids)
  alternate.set(id,g)
  return g
}
const wheelLess=new Map<CarId,BufferGeometry>()
function bodyOnly(id:CarId,base:CarAsset){
  if(!wheelLess.has(id)){
    const g=new BufferGeometry()
    for(const k in base.g.attributes)g.setAttribute(k,base.g.attributes[k])
    const ids=base.g.index!.array,c=base.g.attributes.color
    g.setIndex(Array.from(ids).filter(i=>c.getY(i)<.01))
    wheelLess.set(id,g)
  }
  return wheelLess.get(id)!
}

const panes=new Map<CarId,BufferGeometry>()
function glassOnly(id:CarId,body:BufferGeometry){
  if(!panes.has(id)){
    const g=new BufferGeometry()
    for(const k in body.attributes)g.setAttribute(k,body.attributes[k])
    const c=body.attributes.color
    g.setIndex(Array.from(body.index!.array).filter(i=>{
      const kind=Math.round(c.getX(i)*31.875)
      return kind===2||kind===4
    }))
    panes.set(id,g)
  }
  return panes.get(id)!
}

function buildCabin(){
  const parts:BufferGeometry[]=[]
  const box=(x:number,z:number,y:number,w:number,d:number,h:number,theta=0)=>{
    parts.push(new BoxGeometry(w,h,d).rotateX(theta).translate(x,y,z))
  }
  box(0,.31,.627,1.32,1.85,.34)
  for(const x of [-.352,.352]){
    box(x,.18,.813,.435,.149,.51,.22)
    box(x,.247,1.121,.249,.145,.161,.12)
    for(const dx of [-.093,.093]){
      box(x+dx,.233,1.055,.018,.018,.079)
      box(x+dx*2.253,.137,.86,.057,.176,.351,.24)
    }
  }
  box(0,-.625,.802,1.26,.357,.152)
  box(0,-.293,1.18,.229,.038,.065)
  box(0,-.293,1.24,.027,.03,.064)
  parts.push(new TorusGeometry(.168,.019,6,48).rotateX(.36).translate(.349,.844,-.359))
  box(.349,-.36,.843,.151,.074,.129)
  box(.349,-.351,.857,.307,.029,.034)
  const cabin=mergeGeometries(parts)
  const n=cabin.attributes.position.count, a=new Float32Array(n*4)
  for(let i=0;i<n;i++){
    a[i*4]=16/31.875
    a[i*4+2]=.59
  }
  cabin.setAttribute('color',new BufferAttribute(a,4))
  return cabin
}
const cabin=buildCabin()

export class Automobile {
  readonly root=new Group()
  readonly motion=new Vector4()
  private readonly tyreAngles=new Vector4()
  private readonly wheelSteer=new Vector2()
  private readonly lean=new Vector4()
  readonly material: ShaderMaterial
  readonly model: Mesh
  private glass?:ShaderMaterial
  private accessory?:Mesh
  private lighting?:ReturnType<typeof flares>
  private plate?:Mesh<PlaneGeometry,MeshBasicMaterial>
  private request=0
  constructor(readonly id:Vehicle,private asset:CarAsset,light:Light,paint:number,hero=false){
    const index=fleet.indexOf(id as CarId)
    this.material=new ShaderMaterial({
      uniforms:{...light,glassPass:{value:hero?1:0},hubs:{value:new Vector4(...asset.hubs)},motion:{value:this.motion},
        tyreAngles:{value:this.tyreAngles},wheelSteer:{value:this.wheelSteer},
        lean:{value:this.lean},car:{value:index},paint:{value:rgb(paint)},baseMap:{value:asset.albedo},
        alloy:{value:rgb(wheels[0])},satin:{value:0}},
      vertexShader,fragmentShader:air+fragment,side:DoubleSide
    })
    this.model=new Mesh(asset.g,this.material)
    if(hero)this.model.layers.enable(2)
    this.root.add(this.model)
    if(hero && index>=0){
      const key=id as CarId
      this.glass=new ShaderMaterial({
        uniforms:{...this.material.uniforms,glassPass:{value:2}},
        vertexShader,fragmentShader:air+fragment,side:FrontSide,transparent:true,depthWrite:false
      })
      const window=new Mesh(glassOnly(key,asset.g),this.glass)
      window.renderOrder=3
      this.root.add(window)
      if(key==='r34'||key==='supra'||key==='bmw'){
        const interior=new Mesh(cabin,this.material)
        if(key==='supra')interior.scale.set(.96,.934,.97)
        this.root.add(interior)
      }
      this.lighting=flares(key,light,this.motion)
      this.root.add(this.lighting)
      const [h,z,height]=plates[key]
      this.plate=new Mesh(sheet,new MeshBasicMaterial({map:plateTexture(key)}))
      this.plate.scale.set(height*3.32,height,1)
      this.plate.position.set(0,h,z)
      this.root.add(this.plate)
    }else{
      const shade=new Mesh(sheet,shadows)
      shade.rotation.x=-Math.PI*.5
      shade.position.y=.025
      shade.scale.set(asset.hubs[2]*3.82,(asset.hubs[1]-asset.hubs[0])*2.24,1)
      this.root.add(shade)
    }
  }
  async finish(livery:Livery) {
    const {uniforms:u}=this.material
    u.paint.value.copy(rgb(livery.paint))
    u.alloy.value.copy(rgb(wheels[livery.rim]))
    u.satin.value=livery.satin?1:0
    const token=++this.request
    if(this.accessory)this.accessory.removeFromParent()
    this.model.geometry=this.asset.g
    if(livery.spokes&&this.id in cars&&this.id!=='r34'){
      const donor=await vehicle('r34')
      if(token!==this.request)return
      const id=this.id as CarId
      this.model.geometry=bodyOnly(id,this.asset)
      this.accessory=new Mesh(sixSpoke(id,this.asset,donor),this.material)
      this.accessory.layers.enable(2)
      this.root.add(this.accessory)
    }
  }
  pose(p:Frame,yaw:number,m:Pose){
    this.root.position.set(p.x,p.y+.006,p.z)
    // Pitch is along the road. Project the same ground plane under the
    // tyres when the body is side-on or facing back down a gradient.
    this.root.rotation.set(p.pitch*Math.cos(yaw),-p.heading-yaw,-p.pitch*Math.sin(yaw),'YXZ')
    const radius=this.asset.hubs[3]
    this.motion.set(m.spin/radius,m.steer,m.brake,m.signal)
    if(m.wheels){
      const [fl,fr,rl,rr]=m.wheels
      this.tyreAngles.set(fl.distance/radius,fr.distance/radius,rl.distance/radius,rr.distance/radius)
      this.wheelSteer.set(fl.steer,fr.steer)
    }else{
      this.tyreAngles.setScalar(m.spin/radius)
      this.wheelSteer.setScalar(m.steer)
    }
    const heave=m.heave??0
    this.lean.set(m.roll,m.pitch,heave,Math.max(0,heave-.075))
    if(this.lighting){
      this.lighting.position.y=heave
      this.lighting.rotation.set(m.pitch,0,m.roll)
    }
    if(this.plate){
      this.plate.position.y=plates[this.id as CarId][0]+heave-m.pitch*this.plate.position.z
      this.plate.rotation.set(m.pitch,0,m.roll)
    }
  }
  dispose(){
    this.request++
    this.material.dispose()
    this.glass?.dispose()
    this.plate?.material.dispose()
    this.lighting?.geometry.dispose()
    this.lighting?.material.dispose()
    this.root.removeFromParent()
  }
}

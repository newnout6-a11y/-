import { BufferGeometry, Matrix4, Mesh, MeshBasicMaterial, Points, ShaderMaterial, Texture, Vector4 } from 'three'
import { uploadMesh } from './mesh'
import { Presentation, type Shot } from './stage'

type UnityConfig={
  dataUrl:string;frameworkUrl:string;codeUrl:string;companyName:string;productName:string;
  productVersion:string;devicePixelRatio:number;matchWebGLToCanvasSize:boolean;streamingAssetsUrl:string
}
declare global{
  interface Window{
    createUnityInstance?:(canvas:HTMLCanvasElement,options:UnityConfig,progress:(f:number)=>void)=>Promise<unknown>
    __touge?:UnityStage
  }
}

// Layout shared with Player.cs. The frame contains transforms and material
// parameters only. Geometry crosses the boundary once on first visibility.
const HEADER=112, ROW=56, LIMIT=768
export const frameCapacity=HEADER+ROW*LIMIT
const matrix=new Matrix4()
const sun=new Vector4()

export class UnityStage extends Presentation {
  private textures=new Map<number,TexImageSource>()
  private meshes=new Map<number,{g:BufferGeometry;points:boolean}>()
  private references=new WeakMap<BufferGeometry,{g:BufferGeometry;points:boolean}>()
  private tick=0
  private consumed=0
  private lastDistance=0
  private snapshot?:Shot
  private time=0
  private presented?:()=>void
  private launched=false
  constructor(private canvas:HTMLCanvasElement){super();this.resize()}

  override async ready(){
    const base=new URL('./assets/Player.',document.baseURI).href
    window.__touge=this
    await new Promise<void>((ok,fail)=>{
      const tag=document.createElement('script')
      tag.src=base+'loader.js'
      tag.onload=()=>ok()
      tag.onerror=()=>fail(new Error('Unity Web loader missing'))
      document.head.append(tag)
    })
    if(!window.createUnityInstance)throw new Error('Unity Web player unavailable')
    await window.createUnityInstance(this.canvas,{
      dataUrl:base+'data',codeUrl:base+'wasm',frameworkUrl:base+'framework.js',
      companyName:'Touge',productName:'TOUGE',productVersion:'1',streamingAssetsUrl:'./assets',
      devicePixelRatio:1,matchWebGLToCanvasSize:false
    },fraction=>{document.documentElement.style.setProperty('--load',String(fraction))})
    this.launched=true
    this.resize()
  }
  override async present(){
    await new Promise<void>((resolve,reject)=>{
      const deadline=window.setTimeout(()=>reject(new Error('Unity did not present a frame')),30000)
      this.presented=()=>{clearTimeout(deadline);resolve()}
    })
  }
  rendered(){
    // OnPostRender runs before Unity submits the final camera commands.
    // Read once the player has returned, still in this animation frame.
    if(this.shutter)queueMicrotask(()=>this.shutter?.(this.canvas))
    if(this.presented){
      this.presented()
      this.presented=undefined
    }
  }
  setQuality(k:number){this.quality=k;this.resize()}
  resize(){
    const c=this.canvas,w=Math.max(2,c.clientWidth),h=Math.max(2,c.clientHeight)
    const scale=Math.min(1.75,Math.min(window.devicePixelRatio,Math.sqrt(1920*1080/(w*h)))*this.quality)
    this.width=Math.round(w*scale)
    this.height=Math.round(h*scale)
    if(c.width!==this.width)c.width=this.width
    if(c.height!==this.height)c.height=this.height
    this.dirty=true
    this.tick++
    if(this.snapshot&&this.world?.hero)this.compose(this.time,this.snapshot)
  }
  draw(t:number,q:Shot){
    if(!this.launched||!this.world?.hero)return
    this.compose(t,q)
    this.snapshot=q
    this.time=t
    this.tick++
  }
  private image(tex?:Texture|null){
    if(!tex?.image)return 0
    this.textures.set(tex.id+1,tex.image as TexImageSource)
    return tex.id+1
  }
  getImage(id:number){return this.textures.get(id)}
  mesh(id:number,vertex:number,index:number,f32:Float32Array,u32:Uint32Array){
    const item=this.meshes.get(id)
    if(!item)throw new Error('Expired geometry '+id)
    uploadMesh(item.g,index,vertex,f32,u32,item.points)
  }
  frame(dst:Float32Array,offset:number,length:number){
    const q=this.snapshot
    if(!q||!this.world?.hero||this.consumed===this.tick)return 0
    if(length<frameCapacity)throw new Error('Unity frame version mismatch')
    const {world,camera}=this,l=world.light
    const h=offset
    this.consumed=this.tick
    this.meshes.clear();this.textures.clear()
    world.scene.updateMatrixWorld()
    dst.set([0,l.uPhase.value,this.time,this.quality,q.boost,q.speed,q.distance,q.showroom,
      this.width,this.height,this.dirty||Math.abs(this.lastDistance-q.distance)>97?1:0,q.place.heading],h)
    this.dirty=false;this.lastDistance=q.distance
    const ahead=q.garage?q.place:world.course.at(q.distance+(q.showroom>.5?0:25))
    dst.set([ahead.x,ahead.y+3.2,ahead.z,1],h+12)
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray(dst,h+16)
    camera.position.toArray(dst,h+32)
    l.uHero.value.toArray(dst,h+36)
    l.uLamps.value.toArray(dst,h+40)
    l.uSun.value.toArray(dst,h+44)
    l.uAmbient.value.toArray(dst,h+48)
    l.uDirect.value.toArray(dst,h+52)
    l.uHaze.value.toArray(dst,h+56)
    const dir=l.uSun.value
    sun.set(dir.x,dir.y,dir.z,0).applyMatrix4(matrix)
    const w=Math.max(.001,sun.w)
    dst.set([.5+.5*sun.x/w,.5+.5*sun.y/w,Math.min(w,1),0],h+60)
    dst.set([l.uSky,l.uBlocks,l.uSigns,l.uAsphalt,l.uWear,l.uAggregate,l.uGround,l.uRelief,l.uCanopy,l.uPanel,l.uGrove,l.uTopo]
      .map(a=>this.image(a.value)),h+64)
    const {lane,half,lanes,length:finish}=world.course.spec
    dst.set([lane,half,lanes,q.free?-200:finish],h+76)
    dst[h+80]=camera.projectionMatrix.elements[5]
    dst[h+81]=this.shutter?1:0
    dst[h+82]=l.uDawn.value
    dst[h+84]=this.image(l.uWild.value)
    dst[h+85]=this.image(l.uBuilding.value)
    dst[h+86]=this.image(l.uProps.value)
    l.uLaneFrame.value.toArray(dst,h+88)
    let count=0
    world.scene.traverseVisible(obj=>{
      if(!(obj instanceof Mesh)&&!(obj instanceof Points))return
      const g=obj.geometry as BufferGeometry
      const m=obj.material as ShaderMaterial
      const u=m.uniforms
      const points=obj instanceof Points
      const kind=obj===world.sky?0:m===world.materials.solid?1:obj===world.road?2:
        points?g.attributes.effect?8:g.attributes.kind?7:9:
        m instanceof MeshBasicMaterial?5:u.glassPass?u.glassPass.value===2?4:3:6
      if(count>=LIMIT)throw new Error('Too many road spans')
      const row=h+HEADER+count++*ROW
      const id=g.id+1
      let ref=this.references.get(g)
      if(!ref||ref.points!==points){
        ref={g,points}
        this.references.set(g,ref)
      }
      this.meshes.set(id,ref)
      const vertices=g.attributes.position.count
      // Transport reads only the fields associated with this kind.
      dst[row]=kind;dst[row+1]=id
      dst[row+2]=vertices*(points?4:1)
      dst[row+3]=points?vertices*6:g.index?.count??vertices
      obj.matrixWorld.toArray(dst,row+4)
      if(kind===3||kind===4){
        u.hubs.value.toArray(dst,row+20)
        u.motion.value.toArray(dst,row+24)
        dst[row+30]=u.satin.value
        dst[row+31]=u.car.value
        u.paint.value.toArray(dst,row+32)
        u.alloy.value.toArray(dst,row+36)
        dst[row+40]=this.image(u.baseMap.value)
        dst[row+41]=u.glassPass.value
        u.tyreAngles.value.toArray(dst,row+44)
        u.wheelSteer.value.toArray(dst,row+48)
        u.lean.value.toArray(dst,row+52)
      }else if(kind===5)dst[row+40]=this.image((obj.material as MeshBasicMaterial).map)
      else if(kind===7)u.motion.value.toArray(dst,row+24)
      dst[row+42]=obj.layers.mask
      dst[row+43]='version' in g.attributes.position?g.attributes.position.version:0
    })
    dst[h]=count
    return this.tick
  }
}

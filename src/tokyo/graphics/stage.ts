import { BackSide, CubeCamera, Group, LinearMipmapLinearFilter, Mesh,
  NoBlending, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial,
  SphereGeometry, Vector2, Vector3, Vector4, WebGLCubeRenderTarget, WebGLRenderer, WebGLRenderTarget } from 'three'
import { angle as wrapAngle,gridOffset } from '../hakone'
import { cars,type CarId,type Livery } from '../cars'
import { Course,clamp,smooth,damp,type Frame } from '../course'
import { scenery,vehicle,type Scenery } from './assets'
import { Automobile } from './automobile'
import { still,type Pose } from '../vehicle'
import { surfaceMaterials } from './materials'
import { Sun } from './sun'
import { blocksDriver,eyePoint,portraitBoom,launchFov,type Photo } from '../lens'
import { bayPose,service } from './locations/workshop'
import { lights,passLight } from './light'
import { Expressway } from './expressway'
import { pavement } from './asphalt'
import air from './air.glsl?raw'
import composite from './composite.glsl?raw'

export interface Shot {
  dawn?:boolean
  place:Frame; distance:number; yaw:number; pose:Pose; speed:number; boost:number;
  photo?:Photo;follow?:number;free?:boolean;showroom:number; orbit:number; tilt?:number; zoom?:number; garage:boolean; view:number; impact:number; headlights:boolean
}
const up=new Vector3(0,1,0)
const projectedSun=new Vector4()
const eye=new Vector3(), aim=new Vector3(),centre=new Vector3(),front=new Vector3()
const axis=new Vector3(),position=new Vector3(),look=new Vector3()

export class World {
  readonly scene=new Scene()
  readonly light
  readonly materials
  readonly road
  readonly sides
  readonly sky
  readonly vehicles=new Group()
  readonly traffic:Automobile[]=[]
  hero!:Automobile
  private selection=0
  private removeLand? : ()=>void
  constructor(readonly course:Course,assets:Scenery){
    this.light=lights(course.id,assets)
    this.materials=surfaceMaterials(this.light)
    this.sides=new Expressway(course,this.materials,assets.land)
    this.removeLand=assets.land?.attach(this.sides.group,this.materials)
    this.road=pavement(course,this.light)
    this.sky=new Mesh(new SphereGeometry(700,24,12),new ShaderMaterial({
      uniforms:this.light,depthWrite:false,side:BackSide,blending:NoBlending,
      vertexShader:`
        varying vec3 ray;
        void main(){
          ray=position;
          gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position.z=gl_Position.w;
        }`,fragmentShader:air+`
        varying vec3 ray;
        void main(){gl_FragColor=vec4(outputLight(sky(normalize(ray))),1.);}`
    }))
    this.sky.frustumCulled=false
    this.sky.renderOrder=-5
    this.scene.add(this.sky,this.sides.group,this.road,this.vehicles)
  }
  async select(id:CarId,livery:Livery){
    const token=++this.selection
    if(this.hero?.id===id){
      await this.hero.finish(livery)
      return
    }
    const body=await vehicle(id)
    if(token!==this.selection)return
    const car=new Automobile(id,body,this.light,cars[id].paint,true)
    await car.finish(livery)
    if(token!==this.selection){car.dispose();return}
    if(this.hero)this.hero.dispose()
    this.hero=car
    this.vehicles.add(car.root)
    this.light.uProbeWeight.value=0
  }
  dispose(){
    this.selection++
    this.removeLand?.()
    this.sides.dispose()
    this.road.geometry.dispose()
    this.road.material.dispose()
    this.sky.geometry.dispose()
    this.sky.material.dispose()
    this.hero?.dispose()
    this.materials.solid.dispose()
    this.materials.halos.dispose()
    this.scene.clear()
  }
}

export abstract class Presentation {
  readonly camera=new PerspectiveCamera(40,1,.316,82000)
  private request=0
  protected height=1
  protected width=1
  protected quality=1
  protected dirty=true
  private photographing=false
  world!:World
  abstract resize():void
  abstract setQuality(level:number):void
  abstract draw(t:number,q:Shot):void
  ready(){return Promise.resolve()}
  present(){return Promise.resolve()}
  protected shutter?:(canvas:HTMLCanvasElement)=>void
  // Read the game canvas only on the requested frame, before WebGL discards
  // its back buffer. No persistent readback and no overlays in the image.
  photograph(){
    return new Promise<Blob>((resolve,reject)=>{
      if(this.shutter){reject(new Error('Camera busy'));return}
      const deadline=window.setTimeout(()=>{
        this.shutter=undefined
        reject(new Error('Frame not available'))
      },5000)
      this.shutter=canvas=>{
        this.shutter=undefined
        clearTimeout(deadline)
        try{
          canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Cannot encode photo')),'image/jpeg',.97)
        }catch(error){reject(error)}
      }
    })
  }
  async load(course:Course,id:CarId,livery:Livery){
    const token=++this.request
    const [textures]=await Promise.all([scenery(course.id),vehicle(id)])
    if(token!==this.request)return false
    const world=new World(course,textures)
    try{await world.select(id,livery)}catch(e){world.dispose();throw e}
    if(token!==this.request){world.dispose();return false}
    this.world?.dispose()
    this.world=world
    this.dirty=true
    return true
  }
  private lensTime=-1
  private swingYaw=0
  private garageLens(t:number,q:Shot){
    const {camera:c,width:w,height:h}=this
    const aspect=w/h,small=aspect<1.09
    const {place:p}=q
    const angle=.643+.035*Math.sin(.224*t)-q.orbit
    const side=Math.sin(angle),end=Math.cos(angle)
    // A superellipse stays inside the aisle even between cardinal views.
    const radius=((side/4.18)**6+(end/(end<0?4.48:7.48))**6)**(-1/6)
    const height=1.176+.078*Math.cos(t*.27)+.166*(1.-end)
    const heading=p.heading-angle
    c.position.set(p.x+Math.sin(heading)*radius,p.y+height,p.z-Math.cos(heading)*radius)
    const width=(small?5.78:7.74)+1.07*smooth((Math.abs(side)-.62)/.31)
    c.fov=2*Math.atan(width*.5/(radius*Math.min(aspect,2.18)))*180/Math.PI
    c.aspect=aspect
    c.up.copy(up)
    c.lookAt(p.x,p.y+(small?.727:.824),p.z)
    c.setViewOffset(w,h,-w*(small?0:.129),h*(small?.071:.004),w,h)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }
  private photoLens(q:Shot,shot:Photo){
    const {camera:c,width:w,height:h}=this
    const p=q.place
    const a=eyePoint(this.world.course,q.distance,p,shot.angle,shot.radius,shot.height)
    c.position.set(a.x,a.y,a.z)
    c.aspect=w/h
    c.fov=2*Math.atan(Math.tan(shot.fov*Math.PI/360)*Math.max(1,h/w*1.105))*180/Math.PI
    c.up.copy(up)
    c.clearViewOffset()
    c.lookAt(p.x,p.y+shot.focus,p.z)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }
  private lens(t:number,q:Shot){
    if(q.photo)return this.photoLens(q,q.photo)
    if(q.garage)return this.garageLens(t,q)
    const {camera:c,width:w,height:h}=this
    const aspect=w/h
    const menu=smooth(q.showroom)
    const narrow=clamp((1.54-aspect)*1.45,0,1)
    const small=aspect<1
    const angle=.668+.031*Math.sin(.208*t)-q.orbit*menu
    const {place:p}=q
    centre.set(p.x,p.y,p.z)
    const delta=clamp(t-this.lensTime,0,.1)
    this.lensTime=t
    // Show the car's angle to the path without swinging the camera by
    // the entire slip angle. A hood camera always follows the chassis.
    const wanted=wrapAngle(q.yaw+.72*wrapAngle((q.follow??q.yaw)-q.yaw))
    this.swingYaw=menu>.7?wanted:wrapAngle(this.swingYaw+damp(0,wrapAngle(wanted-this.swingYaw),9,delta))
    const orbit=q.view>=2?0:q.orbit*(1-menu)
    const tilt=q.view>=2?0:q.tilt??0
    const manual=smooth(Math.abs(orbit)/1.26+Math.abs(tilt)*2.7)
    const az=p.heading+(q.view===2?q.yaw:this.swingYaw)+orbit
    front.set(Math.sin(az),0,-Math.cos(az))
    axis.set(Math.cos(az),0,Math.sin(az))
    const speed=clamp(q.speed/78,0,1)
    const hood=q.view===2
    const far=q.view===1
    const rear=q.view===3
    const widthAllowance=portraitBoom(aspect,manual,far)
    const boom=(far?8.55:5.49+.62*speed)+(q.zoom??0)+widthAllowance
    const trailing=hood?-1.21:rear?-6.6:boom*Math.cos(tilt)
    position.copy(centre).addScaledVector(front,-trailing)
    position.y+=hood?1.27:rear?1.71:Math.max(.81,(far?3.92:1.72+.51*speed)+boom*Math.sin(tilt)-.32*manual)
    const direction=Math.cos(az-p.heading)
    position.y-=p.pitch*trailing*direction
    if(!rear&&!hood){
      // Constrain the camera itself to the roadway even when the tail
      // passes close to a cutting. Do not turn it with the steering wheel.
      const road=this.world.course
      const past=road.at(q.distance-trailing*direction)
      const x=(position.x-past.x)*Math.cos(past.heading)+(position.z-past.z)*Math.sin(past.heading)
      const edge=road.edge(q.distance-trailing*direction,Math.sign(x))-.45
      // Lift a side shot over the rail. Sliding the eye all the way to
      // the shoulder can put the lens inside a car that's already there.
      const correction=clamp(x,-edge,edge)-x
      const shift=correction*(1-manual)
      position.x+=Math.cos(past.heading)*shift
      position.z+=Math.sin(past.heading)*shift
      if(manual>0)position.y+=manual*clamp(Math.abs(correction)*.61,0,3.5)
      position.y+=clamp(past.y-p.y+p.pitch*trailing*direction,-.24,.24)*.82
    }
    const lead=10*(1-manual)
    look.copy(centre).addScaledVector(front,rear?-6:hood?20:lead)
    look.y+=rear?.6:hood?1.12:.87-.1*manual+p.pitch*lead*direction
    if(!rear){
      const ahead=this.world.course.at(q.distance+direction*(16+speed*7))
      const curve=wrapAngle(ahead.heading-p.heading)
      look.addScaledVector(axis,clamp(curve*(hood?2.7:3.67),-2.28,2.28)*(1-manual)*Math.min(1,aspect))
    }
    if(q.impact>0){
      position.x+=Math.sin(t*127)*q.impact*.071
      position.y+=Math.sin(t*77)*q.impact*.055
    }
    const swing=(1-menu)*2.474
    const baseRadius=9.96+.134*Math.sin(t*.22)
    // Shorten the lens before the photographer would step through a rail.
    const lateral=Math.sin(angle+swing)
    const room=this.world.course.edge(0,-Math.sign(lateral))-.23+(this.world.course.id==='pass'?Math.sign(lateral)*gridOffset:0)
    const radius=Math.min(baseRadius,room/Math.max(.04,Math.abs(lateral)))
    eye.copy(centre).addScaledVector(front,radius*Math.cos(angle+swing))
    eye.addScaledVector(axis,-radius*Math.sin(angle+swing))
    eye.y+=1.21+.045*Math.sin(t*.34)
    aim.copy(centre)
    const framing=.66*Math.cos(q.orbit)
    aim.addScaledVector(axis,small?0:framing)
    aim.y+=small?.81:1.131
    const poseWeight=1-Math.pow(1-menu,1.59)
    c.position.copy(position).lerp(eye,poseWeight)
    if(menu>0.&&menu<1.){
      c.position.y+=1.14*Math.sin(menu*Math.PI)
    }
    // Keep the car under the lens until it swings past the broadside.
    // Aiming along the road here would crop the rear quarter mid-orbit.
    aim.y+=.24*Math.sin(menu*Math.PI)
    look.lerp(aim,smooth(q.showroom/.5))
    const sideView=smooth((Math.abs(lateral)-.69)/.31)
    const menuWidth=(small?4.65:6.05)+sideView*1.56
    const menuFov=2*Math.atan(menuWidth*.5/(radius*Math.min(1.94,aspect)))*180/Math.PI
    const chaseFov=(hood?70:far?60:53.5)+speed*7+q.boost*6.7+narrow*12-manual*(far?14:9)*(1-narrow)
    c.fov=chaseFov+(menuFov-chaseFov)*menu
    c.aspect=aspect
    c.up.copy(up)
    c.lookAt(look)
    c.rotateZ((1-menu)*(-q.pose.roll*.16+q.impact*Math.sin(t*54)*.009))
    const x=small?0:.017
    const y=small?-.044:-.026
    c.updateMatrixWorld()
    if(menu>0&&aspect<1.22&&!hood&&!rear){
      const {root,model}=this.world.hero
      root.updateMatrix()
      if(!model.geometry.boundingBox)model.geometry.computeBoundingBox()
      c.fov=launchFov(c.fov,aspect,c.matrixWorldInverse,root.matrix,model.geometry.boundingBox!)
    }
    c.setViewOffset(w,h,-w*x*menu,-h*y*menu,w,h)
    c.updateProjectionMatrix()
  }
  protected compose(t:number,q:Shot){
    const {world}=this
    if(q.photo&&!this.photographing)this.dirty=true
    this.photographing=!!q.photo
    world.light.uQuality.value=this.quality
    const free=!!q.free
    if(passLight(world.light,q.dawn!==false&&!q.garage,q.showroom))this.dirty=true
    world.sides.update(q.distance,q.showroom>.05,free)
    world.road.material.uniforms.uFinish.value=free?-200:world.course.spec.length
    const l=world.light
    const {x,y,z,heading}=q.place
    l.uHero.value.set(x,y,z,heading+q.yaw)
    if(world.course.id==='night'){
      const p=world.course.at(q.distance)
      l.uLaneFrame.value.set(p.x,p.z,p.heading,q.distance)
    }
    l.uLamps.value.set(q.headlights?1:.045,q.pose.brake,q.pose.signal,0)
    l.uTime.value=t;l.uRoadS.value=q.distance;l.uSpeed.value=q.speed
    l.uPixels.value=this.height
    world.hero.pose(q.place,q.yaw,q.pose,q.follow,q.garage)
    this.lens(t,q)
    world.hero.root.visible=!!q.photo||q.showroom>.03||q.view!==2
    if(world.traffic.length){
      centre.set(x,y+.83,z)
      for(const {root,model} of world.traffic){
        root.visible=!blocksDriver(this.camera.position,centre,root.position,root.quaternion,model.geometry.boundingBox!)
      }
    }
  }
}

export class Stage extends Presentation {
  readonly renderer:WebGLRenderer
  readonly sun=new Sun()
  private readonly flat=new Scene()
  private readonly ortho=new OrthographicCamera(-1,1,1,-1,0,1)
  private readonly frame=new WebGLRenderTarget(32,32,{samples:2})
  private readonly probe=new WebGLCubeRenderTarget(256,{generateMipmaps:true,minFilter:LinearMipmapLinearFilter})
  private readonly probeCam=new CubeCamera(.36,82000,this.probe)
  private readonly bloom=new WebGLRenderTarget(16,16,{depthBuffer:false})
  private readonly finish
  private readonly quad
  private lastProbe=-100
  private parkedProbe=false
  constructor(canvas:HTMLCanvasElement){
    super()
    this.renderer=new WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'})
    this.renderer.info.autoReset=false
    const vertexShader=`varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`
    this.finish=new ShaderMaterial({
      uniforms:{picture:{value:this.frame.texture},bloom:{value:this.bloom.texture},
        pixel:{value:new Vector2()},solar:{value:new Vector3()},power:{value:0},clock:{value:0},phase:{value:0}},
      vertexShader,fragmentShader:composite,depthWrite:false,depthTest:false,blending:NoBlending
    })
    const blur=new ShaderMaterial({uniforms:{picture:{value:this.frame.texture},pixel:this.finish.uniforms.pixel},
      vertexShader,depthWrite:false,depthTest:false,
      fragmentShader:`
      varying vec2 st;
      uniform sampler2D picture;
      uniform vec2 pixel;
      void main(){
        vec3 bright=vec3(0.);
        for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
          vec3 c=texture2D(picture,st+vec2(float(i),float(j))*pixel*2.).rgb;
          bright+=max(c*c*2.-.255,vec3(0.));
        }
        gl_FragColor=vec4(bright*.113,1.);
      }`
    })
    this.quad=new Mesh(new PlaneGeometry(2,2),[blur,this.finish])
    this.flat.add(this.quad)
    this.renderer.setClearColor(0x112236)
    this.resize()
  }
  setQuality(level:number){
    this.quality=level
    this.sun.quality(level)
    const samples=level<.75?0:level>1?4:2
    if(this.frame.samples!==samples){this.frame.dispose();this.frame.samples=samples}
    this.resize()
    this.dirty=true
  }
  resize(){
    const {clientWidth:w,clientHeight:h}=this.renderer.domElement
    const density=Math.min(window.devicePixelRatio,Math.sqrt(1920*1080/Math.max(1,w*h)))
    const scale=Math.min(1.75,density*this.quality)
    this.width=Math.max(2,Math.round(w*scale))
    this.height=Math.max(2,Math.round(h*scale))
    this.renderer.setSize(this.width,this.height,false)
    this.frame.setSize(this.width,this.height)
    this.bloom.setSize(Math.ceil(this.width/5),Math.ceil(this.height/5))
    this.finish.uniforms.pixel.value.set(1/this.width,1/this.height)
    this.dirty=true
  }
  draw(t:number,q:Shot) {
    const {world,renderer:r,camera:c}=this
    if(!world?.hero)return
    r.info.reset()
    this.compose(t,q)
    const l=world.light
    const {x,y,z}=q.place
    const high=this.quality>.75
    this.sun.draw(r,world,q,this.dirty)
    const parked=q.showroom>.988
    const refresh=this.dirty||parked!==this.parkedProbe||t-this.lastProbe>(parked?2.7:high?.225:.61)
    if(refresh){
      world.vehicles.visible=false
      this.probeCam.position.set(x,y+1.25,z)
      l.uPixels.value=this.probe.width
      l.uProbe.value=null
      this.probeCam.update(r,world.scene)
      this.lastProbe=t
      this.parkedProbe=parked
      world.vehicles.visible=true
    }
    l.uProbe.value=this.probe.texture
    l.uProbeWeight.value=.94
    this.dirty=false
    l.uPixels.value=this.height
    r.setRenderTarget(this.frame)
    r.render(world.scene,c)
    const u=this.finish.uniforms
    const sun=l.uSun.value
    projectedSun.set(sun.x,sun.y,sun.z,0).applyMatrix4(c.matrixWorldInverse).applyMatrix4(c.projectionMatrix)
    const w=Math.max(.001,projectedSun.w)
    u.solar.value.set(.5+.5*projectedSun.x/w,.5+.5*projectedSun.y/w,clamp(w,0,1))
    u.power.value=q.boost+.18*clamp((q.speed-35)/35,0,1)
    u.clock.value=t;u.phase.value=l.uPhase.value
    const mats=this.quad.material
    const mesh=this.quad as Mesh
    if(high){
      r.setRenderTarget(this.bloom)
      mesh.material=mats[0]
      r.render(this.flat,this.ortho)
    }
    u.bloom.value=high?this.bloom.texture:null
    r.setRenderTarget(null)
    mesh.material=this.finish
    r.render(this.flat,this.ortho)
    this.shutter?.(r.domElement)
    mesh.material=mats
  }
}
export function parked(course:Course,garage=false):Shot{
  return {place:garage?bayPose(course):course.at(0,course.id==='pass'?gridOffset:0),distance:garage?service.s:0,yaw:0,pose:{...still},speed:0,boost:0,showroom:1,orbit:0,
    garage,view:0,impact:0,headlights:course.id==='night'}
}

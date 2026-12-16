import { DepthTexture, LessEqualCompare, LinearFilter, Matrix4, OrthographicCamera,
  UnsignedIntType, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three'
import type { World, Shot } from './stage'

function target(size:number){
  const depthTexture=new DepthTexture(size,size,UnsignedIntType)
  depthTexture.compareFunction=LessEqualCompare
  depthTexture.minFilter=depthTexture.magFilter=LinearFilter
  return new WebGLRenderTarget(size,size,{depthTexture})
}

const centre=new Vector3()
const eye=new Vector3()
const sunView=new Matrix4()
/** The low angle at Hakone makes conventional square shadow maps particularly
 * wasteful. The far map is compressed vertically in light space. A second,
 * fine map follows the wheels and preserves their long contact shadows. */
export class Sun {
  private terrain=target(2048)
  private mobile=target(768)
  private far=new OrthographicCamera()
  private near=new OrthographicCamera()
  private origin=new Vector3(1e8,0,0)
  constructor(){
    this.far.layers.set(1)
    this.near.layers.set(2)
  }
  quality(k:number){
    const width=k<.75?1024:k>1?3072:2048
    const small=k<.75?384:k>1?1024:768
    if(this.terrain.width!==width){
      this.terrain.dispose()
      this.mobile.dispose()
      this.terrain=target(width)
      this.mobile=target(small)
    }
    this.origin.x=1e8
  }
  private map(r:WebGLRenderer,world:World,cam:OrthographicCamera,dst:WebGLRenderTarget,
      projection:Matrix4,w:number,h:number,depth:number){
    const l=world.light
    cam.left=-w;cam.right=w;cam.bottom=-h;cam.top=h
    cam.near=.15;cam.far=depth
    cam.position.copy(centre).addScaledVector(l.uSun.value,depth*.63)
    cam.lookAt(centre)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    r.setRenderTarget(dst)
    r.render(world.scene,cam)
  }
  draw(r:WebGLRenderer,world:World,q:Shot,dirty:boolean){
    const {x,y,z}=q.place,l=world.light
    const pass=world.course.id==='pass'
    l.uTexel.value.set(1/this.terrain.width,1/this.mobile.width)
    l.uCasting.value=1
    l.uCarMap.value=null
    eye.set(x,y,z)
    if(dirty||this.origin.distanceToSquared(eye)>(pass?361:1521)||!l.uSunMap.value){
      l.uSunMap.value=null
      this.origin.copy(eye)
      const p=world.course.at(q.distance+(q.showroom>.5?0:25))
      centre.set(p.x,p.y+3.2,p.z)
      this.map(r,world,this.far,this.terrain,sunView,pass?72:99,pass?21:77,460)
      l.uSunMatrix.value.copy(sunView)
      l.uSunMap.value=this.terrain.depthTexture
    }
    centre.set(x,y+.75,z)
    this.map(r,world,this.near,this.mobile,l.uCarMatrix.value,5.25,pass?2.66:4.65,37)
    l.uCarMap.value=this.mobile.depthTexture
    l.uCasting.value=0
    r.setRenderTarget(null)
  }
}

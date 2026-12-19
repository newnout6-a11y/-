import {clamp,damp,type Course,type Frame} from './course'
import {angle} from './hakone'
import {along, closestSight} from './tour'
import {Box3,Matrix4,Quaternion,Ray,Vector3} from 'three'

/** Keep the orbit while parked. At speed ease back along the shorter arc
 * once the driver lets go. Only the lens changes, never the steering. */
export class LookAround {
  private azimuth=0
  private elevation=0
  private delay=0
  private zoomTarget=0
  yaw=0
  tilt=0
  zoom=0
  turn(dx:number,dy:number,zoom:number){
    if(dx||dy){
      this.azimuth=angle(this.azimuth+dx)
      this.elevation=clamp(this.elevation+dy,-.22,.61)
      this.delay=.79
    }
    this.zoomTarget=clamp(this.zoomTarget+zoom,-1.8,4.3)
  }
  reset(yaw=0){
    this.yaw=this.azimuth=angle(yaw)
    this.delay=this.elevation=this.zoomTarget=this.tilt=this.zoom=0
  }
  update(dt:number,speed:number,held:boolean){
    if(!held&&speed>1.1){
      this.delay=Math.max(0,this.delay-dt)
      if(!this.delay){
        this.azimuth=damp(this.azimuth,0,5.6,dt)
        this.elevation=damp(this.elevation,0,5.6,dt)
      }
    }
    this.yaw=angle(this.yaw+damp(0,angle(this.azimuth-this.yaw),24,dt))
    this.tilt=damp(this.tilt,this.elevation,21,dt)
    this.zoom=damp(this.zoom,this.zoomTarget,12,dt)
    if(!held&&Math.abs(this.yaw)+Math.abs(this.azimuth)<.0007)this.yaw=this.azimuth=0
    if(!held&&Math.abs(this.tilt)+Math.abs(this.elevation)<.0007)this.tilt=this.elevation=0
  }
}

/** Allow room for the rear corner of a sideways car at the short edge
 * of a portrait display. Keep the normal chase distance on a desktop. */
export function portraitBoom(aspect:number,manual:number,far:boolean){
  const extra=Math.max(0,3.11/aspect-3.32)
  return extra*(far?.59:1)+manual*Math.max(0,1.74/aspect-1.57)
}

const extent=new Vector3(),pose=new Matrix4()
// The camera follows a chord across the start orbit. In portrait the wide
// side of a coupe can cross the short edge halfway through the move.
export function launchFov(ideal:number,aspect:number,view:Matrix4,car:Matrix4,bounds:Box3){
  pose.multiplyMatrices(view,car)
  let tangent=Math.tan(ideal*Math.PI/360)
  const {min,max}=bounds
  for(let i=0;i<8;i++){
    extent.set(i&1?min.x:max.x,i&2?min.y:max.y,i&4?min.z:max.z).applyMatrix4(pose)
    tangent=Math.max(tangent,Math.abs(extent.x)/(.913*aspect*Math.max(.01,-extent.z)))
  }
  return Math.max(ideal,Math.atan(tangent)*360/Math.PI)
}

/** Angles are relative to the road, so a parked car can be photographed in
 * either direction. FOV always describes the short side in landscape. */
export type Photo={angle:number;height:number;radius:number;focus:number;fov:number}
export function driftPhoto(yaw:number,follow:number,orbit:number):Photo{
  // Keep the near side of the sliding car visible, leaving room for its wake.
  const slip=angle(yaw-follow)
  const side=Math.abs(orbit)>.05?orbit:slip<0?.27:-.27
  return {angle:angle(follow+side),height:1.36,radius:7.3,focus:1.03,fov:42}
}
export function adjustPhoto(shot:Photo,dx:number,dy:number,zoom:number):Photo{
  return {...shot,angle:angle(shot.angle+dx),height:clamp(shot.height+dy*6.1,.52,6.8),
    fov:clamp(shot.fov*Math.exp(.14*zoom),19,82)}
}
export function firstPhoto(course:Course,s:number,x:number,yaw:number):Photo{
  const point=closestSight(s)
  const portrait=course.id==='pass'&&Math.abs(along(s,point.s))<31&&x*point.side>4
  const front=Math.cos(yaw)<0?-1:1
  if(portrait){
    const setups:Record<string,number[]>={
      pass:[9.91,1.13,1.13,28],falls:[10.22,1.262,2.447,44],tea:[9.99,1.43,1.687,36],
      lake:[10.78,2.61,1.403,32],pier:[10.61,2.646,1.4,35],cedars:[10.9,1.247,2.118,38],
      sky:[9.771,1.573,1.671,32],fuji:[10.36,1.556,1.719,29],workshop:[10.704,1.29,1.745,36]
    }
    const [radius,height,focus,fov]=setups[point.id]
    return {angle:point.view,height,radius,focus,fov}
  }
  // From near the centre line, looking back over the car's outer shoulder.
  const near=x<0?-1:1
  return {angle:Math.PI*front*.738*near,height:1.14,radius:7.6,focus:.89,fov:33}
}

/** Move a virtual camera on an arc, clipping that arc to the INSIDE of the
 * roadside rail. A curved edge must be sampled at the eye, not at the car. */
export function eyePoint(road:Course,s:number,p:Frame,angle:number,radius:number,height:number){
  const yaw=p.heading+angle
  const x=p.x-radius*Math.sin(yaw),z=p.z+radius*Math.cos(yaw)
  let station=s-radius*Math.cos(angle)
  let a=road.at(station)
  station+=(x-a.x)*Math.sin(a.heading)-(z-a.z)*Math.cos(a.heading)
  a=road.at(station)
  const dx=Math.cos(a.heading),dz=Math.sin(a.heading)
  const lateral=(x-a.x)*dx+(z-a.z)*dz
  const limit=road.edge(station,Math.sign(lateral))-.282
  const correction=clamp(lateral,-limit,limit)-lateral
  const eyeX=x+dx*correction,eyeZ=z+dz*correction
  // Turning the camera to the outside at the verge can put the clipped
  // eye inside the door. Rise smoothly above the car on that part of the arc.
  const range=Math.hypot(eyeX-p.x,eyeZ-p.z)
  const weight=clamp(1-range/5.3,0,1)
  const rise=weight*weight*(3-2*weight)*5.65
  return {x:eyeX,y:a.y+height+rise,z:eyeZ}
}

const local=new Quaternion(),sightline=new Ray(),hit=new Vector3(),body=new Box3()
const margin=new Vector3(.36,.28,.26)
/** Clip only the finite eye-to-driver segment. A long ray would also remove
 * the next vehicle we are about to catch. Work in the other car's local
 * axes so a tall van on a bend and a low coupe under the high camera differ. */
export function blocksDriver(eye:Vector3,driver:Vector3,centre:Vector3,rotation:Quaternion,bounds:Box3){
  const reach=eye.distanceToSquared(driver)
  if(centre.distanceToSquared(eye)>2*reach+50)return false
  local.copy(rotation).invert()
  sightline.origin.subVectors(eye,centre).applyQuaternion(local)
  sightline.direction.subVectors(driver,eye).applyQuaternion(local).normalize()
  body.copy(bounds).expandByVector(margin)
  if(body.containsPoint(sightline.origin))return true
  return !!sightline.intersectBox(body,hit)&&sightline.origin.distanceToSquared(hit)<reach
}

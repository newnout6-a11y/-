import {clamp,type Course,type Frame} from './course'
import {along, closestSight} from './tour'

/** Angles are relative to the road, so a parked car can be photographed in
 * either direction. FOV always describes the short side in landscape. */
export type Photo={angle:number;height:number;radius:number;focus:number;fov:number}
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
  return {x:x+dx*correction,y:a.y+height,z:z+dz*correction}
}

import R from '@dimforge/rapier3d-compat'
import type {Course} from '../course'
import {sights} from '../tour'
import {profiles,shoulder,type Rail} from './guardrails'
import timber from '../media/world/timber.json' with {type:'json'}

export {timber}
export const coneSpan=2.08
// The city stages have a finite approach behind the grid.
export const roadClosure=-232
export type Zone={
  s:number;x:number;width:number;collected:boolean;expired:boolean;hit:number;hitAt:number
}
export type Prop={
  kind:'cone'|'board'|'piece'|'rail'|'post';rail?:Rail;s:number;x:number;parts?:number[];zone?:Zone
  position:R.Vector;rotation:R.Rotation;hit:boolean;body?:R.RigidBody
  motion?:{linear:R.Vector;angular:R.Vector}
}

export function roadside(course:Course,gates:Zone[]){
  const list:Prop[]=[]
  function put(kind:Prop['kind'],s:number,x:number,zone?:Zone){
    const p=course.at(s,x),a=-p.heading*.5,b=Math.atan(p.pitch)*.5
    const rotation={x:Math.cos(a)*Math.sin(b),y:Math.sin(a)*Math.cos(b),
      z:-Math.sin(a)*Math.sin(b),w:Math.cos(a)*Math.cos(b)}
    list.push({s,x,zone,kind,hit:false,rotation,
      position:{x:p.x,y:p.y+.006+(kind==='board'?timber.size[1]*.5:0),z:p.z}})
  }
  for(const gate of gates)for(const side of [-1,1])put('cone',gate.s,gate.x+gate.width*side,gate)
  if(course.id==='pass'){
    // Keep the main carriageway and every fast-travel bay clear. The verge
    // markers sit on the two tapers of each pull-in, beyond the edge line.
    for(const stop of sights){
      const s=stop.s+37,side=stop.side
      put('board',s,side*(course.edge(s,side)-1.02))
      for(const d of [-35,-40,-45]){
        const at=stop.s+d
        put('cone',at,side*(course.edge(at,side)-.48))
      }
    }
    // Freestanding reflectors are light enough to knock down. They can
    // roll and slide on the gravel, independently of the retaining fence.
    for(let s=0;s<course.extent;s+=18)for(const side of [-1,1]){
      if(shoulder(s,side)>1.14)put('post',s,side*(course.edge(s,side)+.28))
    }
    for(const [s,side] of [[91,1],[99,1],[107,1],[384,-1],[392,-1],[400,-1]]){
      put('post',s,side*(course.edge(s,side)-.36))
    }
  }else{
    for(const side of [-1,1]){
      put('board',roadClosure+9,side*2.3)
      put('cone',roadClosure+16,side*1.5)
    }
  }
  return list
}

function material(shape:R.ColliderDesc){
  return shape.setFriction(.56).setRestitution(.19).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
}

// Match the struck end of the bumper to a Physika specimen. Each sample
// retains the groups still connected by unbroken timber after the impact.
// Speed is the normal closing speed at contact, not the car's speedometer.
export function fractureGroups(speed:number,offset:number){
  const sample=timber.samples.reduce((a,b)=>Math.abs(offset-a.offset)<=Math.abs(offset-b.offset)?a:b)
  return sample.trials.findLast(row=>row.speed<=speed)?.groups??sample.trials[0].groups
}

export function spawn(world:R.World,p:Prop){
  const at=p.position
  const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x,at.y,at.z)
    .setRotation(p.rotation).setCcdEnabled(true).setLinearDamping(.22).setAngularDamping(.43))
  p.body=body
  if(p.kind==='cone'){
    // A heavy rubber foot and a thin shell have a much lower centre of
    // gravity than a solid cone of uniform density.
    world.createCollider(material(R.ColliderDesc.cuboid(.185,.021,.185).setTranslation(0,.021,0).setMass(1.54)),body)
    world.createCollider(material(R.ColliderDesc.roundCone(.286,.116,.027).setTranslation(0,.351,0).setMass(.68)).setFriction(.15),body)
  }else if(p.kind==='post'){
    world.createCollider(material(R.ColliderDesc.cuboid(.149,.024,.149).setTranslation(0,.024,0).setMass(2.68)),body)
    world.createCollider(material(R.ColliderDesc.cylinder(.448,.067).setTranslation(0,.49,0).setMass(.93)),body)
  }else if(p.kind==='rail'){
    const {width,depth,mass}=profiles[p.rail!]
    const length=p.rail==='city'?5:2
    world.createCollider(material(R.ColliderDesc.cuboid(width*.5,depth*.5,length*.5)
      .setMass(mass)).setFriction(.32).setRestitution(.08),body)
  }else if(p.kind==='board'){
    const [w,h,d]=timber.size
    world.createCollider(material(R.ColliderDesc.cuboid(w*.5,h*.5,d*.5).setMass(timber.mass)),body)
  }else{
    // Use the original panel's local origin for every compound. Rapier
    // computes a separate centre of mass from its constituent hulls.
    for(const id of p.parts!){
      const piece=timber.pieces[id],[x,y,z]=piece.position
      const shape=R.ColliderDesc.convexHull(Float32Array.from(piece.vertices.flat()))!
      world.createCollider(material(shape.setTranslation(x,y,z).setMass(piece.mass)),body)
    }
  }
  if(p.motion){
    body.setLinvel(p.motion.linear,true)
    body.setAngvel(p.motion.angular,true)
    p.motion=undefined
  }
  return body
}

/** Preserve both translation and rotation at each new centre of mass. */
export function fracture(world:R.World,p:Prop,groups:number[][]){
  const body=p.body!,position=body.translation(),rotation=body.rotation(),omega=body.angvel()
  const debris=groups.map(parts=>{
    const item:Prop={kind:'piece',position,rotation,parts,s:p.s,x:p.x,hit:true}
    const shard=spawn(world,item)
    shard.setLinvel(body.velocityAtPoint(shard.worldCom()),true)
    shard.setAngvel(omega,true)
    return item
  })
  world.removeRigidBody(body)
  p.body=undefined
  return debris
}

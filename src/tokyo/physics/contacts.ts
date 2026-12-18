import R from '@dimforge/rapier3d-compat'
import type {Course} from '../course'
import {angle} from '../hakone'
import {along} from '../tour'
import {Chassis} from './chassis'
import {Guardrails} from './guardrails'
import {fractureGroups,fracture,roadClosure,roadside,spawn,type Prop,type Zone} from './objects'

await R.init()
const {abs,sin,cos,max}=Math
const bumperHeight=.55
const identity={x:0,y:0,z:0,w:1}
const zero={x:0,y:0,z:0}

function shape(world:R.World,actor:Chassis){
  const [w,l]=actor.hull,r=.095
  const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
    .enabledRotations(false,true,false).setCcdEnabled(true).setCanSleep(false).setGravityScale(0))
  const i=actor.inertia
  const box=R.ColliderDesc.roundCuboid(w-r,.31-r,l-r,r).setFriction(.32).setRestitution(.115)
    .setMassProperties(actor.mass,{...zero,z:-actor.cog},{x:i,y:i,z:i*.45},identity)
    .setCollisionGroups(0x0001fffd).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
  world.createCollider(box,body)
  return body
}

// Bodies are always in the same XYZ system as the road render meshes.
// A car is sprung against the road, loose props have six free axes.
function place(course:Course,actor:Chassis,body:R.RigidBody){
  const p=course.at(actor.s,actor.x)
  const a=p.heading+actor.yaw,c=cos(a),s=sin(a)
  body.setTranslation({x:p.x,y:p.y+bumperHeight+actor.heave,z:p.z},true)
  body.setRotation({x:0,y:-sin(a*.5),z:0,w:cos(a*.5)},true)
  body.setLinvel({x:s*actor.forward+c*actor.right,y:actor.vertical,z:s*actor.right-c*actor.forward},true)
  body.setAngvel({x:0,y:-actor.omega,z:0},true)
}

function project(course:Course,actor:{s:number;x:number},p:R.Vector){
  // Project only into the previous local branch. Nearby hairpins cannot
  // steal the car when the player crosses the lap seam or goes backwards.
  let road=course.at(actor.s)
  for(let i=0;i<2;i++){
    const c=cos(road.heading),s=sin(road.heading)
    const dx=p.x-road.x,dz=p.z-road.z
    actor.s+=(dx*s-dz*c)/max(.45,1-road.bend*(dx*c+dz*s))
    road=course.at(actor.s)
  }
  actor.x=(p.x-road.x)*cos(road.heading)+(p.z-road.z)*sin(road.heading)
  return road
}

function read(course:Course,actor:Chassis,body:R.RigidBody){
  const v=body.linvel(),q=body.rotation()
  const road=project(course,actor,body.translation())
  const heading=-2*Math.atan2(q.y,q.w)
  actor.yaw=angle(heading-road.heading)
  actor.heave=body.translation().y-road.y-bumperHeight
  actor.vertical=v.y
  actor.omega=-body.angvel().y
  actor.forward=v.x*sin(heading)-v.z*cos(heading)
  actor.right=v.x*cos(heading)+v.z*sin(heading)
}

function bumperOffset(course:Course,actor:Chassis,board:Prop){
  const p=course.at(actor.s,actor.x),{x,y,z,w}=board.rotation
  // World direction of the panel's long axis before the impact.
  const tx=1-2*(y*y+z*z),ty=2*(x*y+w*z),tz=2*(x*z-w*y)
  const a=p.heading+actor.yaw
  const dx=board.position.x-p.x,dz=board.position.z-p.z
  const bumper=Math.sign(dx*sin(a)-dz*cos(a))*actor.hull[1]
  const centre=(bumper*sin(a)-dx)*tx+(p.y+bumperHeight+actor.heave-board.position.y)*ty+(-bumper*cos(a)-dz)*tz
  return centre*.93/actor.hull[0]
}

function detach(p:Prop){
  const b=p.body
  if(b&&!b.isSleeping()){
    p.motion={linear:b.linvel(),angular:b.angvel()}
  }
  p.body=undefined
}

function section(world:R.World,course:Course,start:number,guards:Guardrails){
  const road:number[]=[],walls:number[]=[],surface:number[]=[],indices:number[]=[]
  for(let i=0;i<=64;i++){
    const s=start+i
    for(const side of [-1,1]){
      const p=course.at(s,side*(course.edge(s,side)+guards.offset(s,side)-.077))
      road.push(p.x,p.y,p.z)
      walls.push(p.x,p.y-.5,p.z,p.x,p.y+1.12,p.z)
      const u=walls.length/3-2
      if(i>0)indices.push(u-4,u-3,u,u,u-3,u+1)
    }
    const u=i*2
    if(i>0)surface.push(u-2,u-1,u,u,u-1,u+1)
  }
  const mesh=(v:number[],f:number[])=>R.ColliderDesc.trimesh(Float32Array.from(v),Uint32Array.from(f),
    R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED)
  const surfaces=[
    world.createCollider(mesh(road,surface).setCollisionGroups(0x0002ffff).setFriction(.78)),
    world.createCollider(mesh(walls,indices).setFriction(.23).setRestitution(.095))
  ]
  if(course.id!=='pass'&&start<=roadClosure&&start+64>roadClosure){
    const p=course.at(roadClosure)
    surfaces.push(world.createCollider(R.ColliderDesc.cuboid(course.spec.half,.5,.32)
      .setTranslation(p.x,p.y+.49,p.z).setFriction(.42).setRestitution(.08)))
  }
  return surfaces
}

type Member=Chassis|Prop
class Scene {
  readonly world=new R.World({x:0,y:-9.80665,z:0})
  readonly events=new R.EventQueue(true)
  readonly bodies=new Map<Chassis,R.RigidBody>()
  readonly members=new Map<number,Member>()
  private readonly spans=new Map<number,R.Collider[]>()
  private readonly broken=new Map<Prop,number[][]>()
  private readonly touching=new Set<Chassis>()
  private readonly before=new Map<Member,R.Vector>()
  constructor(private guards:Guardrails){
    this.world.numSolverIterations=8
    this.world.numInternalPgsIterations=4
    this.world.maxCcdSubsteps=4
  }
  dispose(){this.events.free();this.world.free()}
  private register(body:R.RigidBody,member:Member){
    for(let i=0;i<body.numColliders();i++)this.members.set(body.collider(i).handle,member)
  }
  private remove(body:R.RigidBody){
    for(let i=0;i<body.numColliders();i++)this.members.delete(body.collider(i).handle)
    this.world.removeRigidBody(body)
  }
  private record(actor:Chassis,other:Member|undefined,ca:number,cb:number){
    const wall=!other||(!(other instanceof Chassis)&&other.kind==='rail')
    this.touching.add(actor)
    if(other&&!(other instanceof Chassis)&&other.kind!=='rail')return
    if(wall)actor.contact=.17
    else actor.trafficHit=true
    // CCD can split the step into unequal durations. Total force times
    // the whole tick would then grossly overestimate the impulse.
    const pre=this.before.get(actor)!,post=this.bodies.get(actor)!.linvel()
    const change=Math.hypot(post.x-pre.x,post.z-pre.z)
    if(change<=actor.collisionSpeed)return
    actor.collisionSpeed=change
    let strongest=-1
    this.world.contactPair(this.world.getCollider(ca),this.world.getCollider(cb),(m,flipped)=>{
      for(let i=0;i<m.numContacts();i++){
        if(m.contactImpulse(i)<=strongest)continue
        const p=flipped?m.localContactPoint2(i):m.localContactPoint1(i)
        if(p){actor.strikeSide=p.x;actor.strikeFront=-p.z;strongest=m.contactImpulse(i)}
      }
    })
  }
  private railContact(course:Course,actor:Chassis,body:R.RigidBody,props:Prop[],h:number){
    if(abs(actor.x)+actor.extent+(actor.speed+abs(actor.omega)*3)*h+.22<course.spec.half)return
    const velocity=body.linvel(),car=body.collider(0)
    let first:R.ColliderShapeCastHit|undefined
    for(const [start,parts] of this.spans){
      if(actor.s<start-5||actor.s>start+69)continue
      // Section trimeshes have the identity transform, so the second
      // witness and normal are already in world coordinates.
      const hit=car.castCollider(velocity,parts[1],zero,.001,h,true)
      if(hit&&(!first||hit.time_of_impact<first.time_of_impact))first=hit
    }
    if(!first)return
    const p=first.witness2,n=first.normal2,v=body.velocityAtPoint(p)
    const speed=-(v.x*n.x+v.z*n.z)
    if(speed<1)return
    const c=body.worldCom(),lever=(p.z-c.z)*n.x-(p.x-c.x)*n.z
    const mass=1/(1/actor.mass+lever*lever/actor.inertia)
    const point={s:actor.s,x:actor.x}
    project(course,point,p)
    const damage=this.guards.strike(point.s,Math.sign(point.x),speed,mass)
    if(!damage)return
    if(damage.loose){
      props.push(damage.loose)
      actor.brokeRail=true
    }
    if(damage.travel<=0)return
    // Work done folding the posts removes kinetic energy. Leave the
    // remaining impulse and contact with the loose beam to Rapier.
    const remaining=Math.sqrt(max(0,speed*speed-2*17000*damage.travel/mass))
    const impulse=mass*(speed-remaining)
    body.applyImpulseAtPoint({x:n.x*impulse,y:0,z:n.z*impulse},p,true)
    actor.contact=.17
    actor.strikeSide=first.witness1.x
    actor.strikeFront=-first.witness1.z
    actor.collisionSpeed=impulse/actor.mass
    this.touching.add(actor)
    for(const [s,parts] of this.spans)if(s<damage.end&&s+64>damage.start){
      for(const part of parts)this.world.removeCollider(part,false)
      this.spans.set(s,section(this.world,course,s,this.guards))
    }
  }
  step(course:Course,actors:Chassis[],props:Prop[],h:number,onHit:(p:Prop,speed:number)=>void){
    const player=actors[0],world=this.world
    const start=Math.floor(player.s/64)*64
    for(const [s,parts] of this.spans)if(abs(s-start)>128){
      for(const part of parts)world.removeCollider(part,false)
      this.spans.delete(s)
    }
    for(let s=start-128;s<=start+128;s+=64)if(!this.spans.has(s))this.spans.set(s,section(world,course,s,this.guards))
    for(const [actor,b] of this.bodies)if(!actors.includes(actor)){
      this.remove(b);this.bodies.delete(actor)
    }
    for(const actor of actors){
      let b=this.bodies.get(actor)
      if(!b){
        b=shape(world,actor)
        this.bodies.set(actor,b)
        this.register(b,actor)
      }
      place(course,actor,b)
    }
    this.touching.clear()
    this.before.clear()
    world.propagateModifiedBodyPositionsToColliders()
    for(const [actor,b] of this.bodies){
      this.before.set(actor,b.linvel())
      this.railContact(course,actor,b,props,h)
    }
    for(const p of props){
      const ds=course.id==='pass'?along(p.s,player.s):p.s-player.s
      if(!p.body&&abs(ds)<82)this.register(spawn(world,p),p)
      if(p.body&&abs(ds)>109){
        const b=p.body;detach(p);this.remove(b)
      }
    }
    for(const p of props)if(p.body)this.before.set(p,p.body.linvel())
    world.timestep=h
    world.step(this.events)
    this.events.drainContactForceEvents(e=>{
      const a=e.collider1(),b=e.collider2(),u=this.members.get(a),v=this.members.get(b)
      if(u instanceof Chassis)this.record(u,v,a,b)
      if(v instanceof Chassis)this.record(v,u,b,a)
      const item=u instanceof Chassis?v:u
      const actor=u instanceof Chassis?u:v
      if(!item||item instanceof Chassis||!(actor instanceof Chassis)||e.totalForceMagnitude()<3)return
      const pre=this.before.get(actor)!,other=this.before.get(item)!
      const dx=pre.x-other.x,dy=pre.y-other.y,dz=pre.z-other.z
      let speed=0
      world.contactPair(world.getCollider(a),world.getCollider(b),(m,flipped)=>{
        const n=m.normal()
        const sign=(u===actor)!==flipped?1:-1
        const centre=this.bodies.get(actor)!.worldCom()
        for(let i=0;i<m.numSolverContacts();i++){
          const pt=m.solverContactPoint(i)!
          const vx=dx-actor.omega*(pt.z-centre.z),vz=dz+actor.omega*(pt.x-centre.x)
          speed=max(speed,(vx*n.x+dy*n.y+vz*n.z)*sign)
        }
      })
      if(!item.hit&&actor===player)onHit(item,speed)
      item.hit=true
      if(item.kind==='board'){
        const groups=fractureGroups(speed,bumperOffset(course,actor,item))
        if(groups.length>(this.broken.get(item)?.length??1))this.broken.set(item,groups)
      }
    })
    for(const [p,groups] of this.broken){
      this.members.delete(p.body!.collider(0).handle)
      const debris=fracture(world,p,groups)
      props.splice(props.indexOf(p),1,...debris)
      for(const piece of debris)this.register(piece.body!,piece)
    }
    this.broken.clear()
    for(const [actor,b] of this.bodies){
      if(this.touching.has(actor)){
        // A stopped vehicle held by its brakes should not creep from small
        // solver corrections while resting on a rail. Real impacts wake it.
        if(actor.speed||actor.omega||actor.collisionSpeed>.075)read(course,actor,b)
        else actor.heave+=actor.vertical*h
      }
      else actor.advance(course,h)
    }
    for(let i=props.length-1;i>=0;i--){
      const p=props[i]
      if(!p.body||p.body.isSleeping())continue
      p.position=p.body.translation()
      p.rotation=p.body.rotation()
      const road=project(course,p,p.position)
      // A cone or splinter can clear a guardrail. Once out of sight below
      // the road deck, remove it so it cannot fall forever in the world.
      if(p.position.y<road.y-3){
        this.remove(p.body)
        p.body=undefined
        props.splice(i,1)
      }
    }
  }
}

/** Keep the WASM world out of clear-road ticks. The broad phase is padded
 * by a whole step of travel and angular sweep before narrow phase and CCD. */
export class Contacts {
  private scene?:Scene
  readonly props:Prop[]
  readonly guards:Guardrails
  constructor(readonly course:Course,gates:Zone[],private onHit:(p:Prop,speed:number)=>void){
    this.props=roadside(course,gates)
    this.guards=new Guardrails(course)
  }
  private nearby(actors:Chassis[],h:number){
    for(let i=0;i<actors.length;i++){
      const a=actors[i]
      const margin=.48+(a.speed+3*abs(a.omega))*h
      if(abs(a.x)+a.extent+margin>=this.course.spec.half)return true
      if(this.course.id!=='pass'&&a.s-a.length-margin<=roadClosure+.32)return true
      for(let j=0;j<i;j++){
        const b=actors[j]
        if(abs(a.s-b.s)<7+margin&&abs(a.x-b.x)<a.extent+b.extent+margin+b.speed*h)return true
      }
      for(const p of this.props){
        if(p.body&&!p.body.isSleeping())return true
        const ds=this.course.id==='pass'?along(p.s,a.s):p.s-a.s
        if(p.motion&&abs(ds)<82)return true
        if(abs(ds)<5+margin&&(p.hit||abs(p.x-a.x)<a.extent+margin+.82))return true
      }
    }
    return false
  }
  step(actors:Chassis[],h:number){
    if(this.nearby(actors,h)){
      this.scene??=new Scene(this.guards)
      this.scene.step(this.course,actors,this.props,h,this.onHit)
    }else for(const a of actors)a.advance(this.course,h)
  }
  dispose(){
    for(const p of this.props)detach(p)
    this.scene?.dispose()
    this.scene=undefined
  }
}

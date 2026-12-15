import type {Course} from '../../course'
import type {Sight} from '../../tour'
import type {Batch,Point} from '../batch'
import type {Item,PropLibrary} from '../props'
import {panel} from '../infrastructure'

/** Fixed foundation aligned to a tangent of the pass. Positive z looks at
 * the road. Heights are in metres above the local finished floor. */
export class Site {
  readonly origin
  readonly angle
  readonly c
  readonly s
  constructor(readonly b:Batch,readonly props:PropLibrary,readonly road:Course,readonly place:Sight,
    readonly setback:number,lift:number){
    this.origin=road.at(place.s,place.side*setback)
    this.origin.y+=lift
    this.angle=this.origin.heading+place.side*Math.PI*.5
    this.c=Math.cos(this.angle);this.s=Math.sin(this.angle)
  }
  at=(x:number,y:number,z:number):Point=>[this.origin.x+x*this.c-z*this.s,this.origin.y+y,this.origin.z+x*this.s+z*this.c]
  box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,mat=14,tile=3,yaw=0)=>{
    this.b.box(this.at(x,y,z),w,h,d,color,this.angle+yaw,mat,tile)
  }
  rod=(a:Point,b:Point,diameter:number,color:number,mat=14,end=diameter,sides=8)=>{
    this.b.tube(this.at(...a),this.at(...b),diameter*.5,color,sides,mat,end*.5)
  }
  beam=(a:Point,b:Point,w:number,color:number,mat=14)=>this.b.bar(this.at(...a),this.at(...b),w,color,mat)
  pane=(a:Point,b:Point,c:Point,d:Point,mat:number,u=1,v=1,color=0xffffff,st?:number[])=>{
    this.b.face(this.at(...a),this.at(...b),this.at(...c),this.at(...d),color,mat,u,v,1,st)
  }
  plate=(x:number,y:number,z:number,width:number,height:number,id:number,yaw=0,frame=0x393634,depth=.066)=>{
    panel(this.b,this.at(x,y,z),this.angle+yaw,width,height,id,frame,depth)
  }
  prop=(key:Item,x:number,y:number,z:number,yaw=0,scale=1,tilt=0,level=1)=>{
    this.b.mesh(this.props.models[key],this.at(x,y,z),this.angle+yaw,scale,tilt,level)
  }
  // Link a straight, level terrace to a curved, sloping roadside.
  apron(z:number,halfWidth:number,mat=115,tint=0xe3e1d9,y=0){
    const {place:p,road:c}=this
    const corner=(x:number):Point=>{
      const s=p.s-x*p.side
      const a=c.at(s,p.side*(c.edge(s,p.side)+.215))
      return [a.x,a.y+.148,a.z]
    }
    for(let x=-halfWidth;x<halfWidth;x++){
      const u=x*.287
      this.b.face(corner(x),corner(x+1),this.at(x+1,y,z),this.at(x,y,z),tint,mat,1,1,1,[u,1,u+.287,1,u+.287,0,u,0])
      const a=corner(x),d=corner(x+1)
      const low=(k:Point):Point=>[k[0],k[1]-1.36,k[2]]
      this.b.face(low(a),low(d),d,a,tint,115,.33,.45)
    }
    for(const x of [-halfWidth,halfWidth]){
      const a=corner(x)
      this.b.face([a[0],a[1]-3,a[2]],this.at(x,-3,z),this.at(x,y,z),a,tint,100,1,1)
    }
  }
  vending(x:number,y:number,z:number){
    this.box(x,y+.927,z,.996,1.755,.781,0xa7291b,14)
    for(const d of [-.38,.38]){
      this.box(x+d,y+.057,z,.103,.113,.72,0x272931)
      this.box(x+d,y+1.804,z,.102,.032,.695,0x7a2724)
    }
    this.plate(x,y+.919,z+.421,.927,1.707,131,0,0x941e13,.065)
    this.box(x,y+1.762,z+.473,.907,.019,.029,0xffeddd,92)
    this.box(x,y+.392,z+.478,.632,.041,.05,0x1a1b1b)
  }
  flag(x:number,z:number,id:number,yaw=0){
    const dx=Math.cos(yaw),dz=Math.sin(yaw)
    this.box(x,.053,z,.426,.139,.443,0xc6c3b4,115)
    this.rod([x,.1,z],[x,3.034,z],.032,0xe1e4da)
    this.rod([x-dx*.08,3.01,z-dz*.08],[x+.797*dx,3.01,z+.797*dz],.026,0xdfddd5)
    const at=(i:number,v:number):Point=>{
      const t=i/5
      const drift=.094*Math.sin(6.3*t+v*1.482)*t
      return [x+dx*(.032+t*.716)-dz*drift,2.98-2.171*v-.048*t*v,z+dz*(.032+t*.716)+dx*drift]
    }
    for(let i=0;i<5;i++)this.pane(at(i,1),at(i+1,1),at(i+1,0),at(i,0),id,1,1,0xffffff,
      [i/5,1,(i+1)/5,1,(i+1)/5,0,i/5,0])
  }
}

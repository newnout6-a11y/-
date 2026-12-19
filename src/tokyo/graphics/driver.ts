import {BoxGeometry,BufferAttribute,BufferGeometry,CylinderGeometry,Group,Mesh,Quaternion,
  SphereGeometry,TorusGeometry,Vector3,type Material} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {CarId} from '../cars'
import type {Pose} from '../vehicle'
import {clamp} from '../course'

// The source cars have different dashboards, seat positions and driving
// sides. Dimensions in metres, measured after applying the GLB transform.
type Seat={x:number;head:number;back:number;hub:number;reach:number;tilt:number;rim:number}
export const seats:Record<CarId,Seat>={
  r34:    {x:.341,head:1.123,back:.217,hub:.838,reach:-.212,tilt:.392,rim:.168},
  supra:  {x:-.312,head:1.039,back:.183,hub:.814,reach:-.337,tilt:.331,rim:.152},
  bmw:    {x:.332,head:1.093,back:.044,hub:.823,reach:-.536,tilt:.323,rim:.154},
  mustang:{x:.373,head:1.138,back:.231,hub:.875,reach:-.212,tilt:.378,rim:.167},
  lada:   {x:-.338,head:1.188,back:-.133,hub:.916,reach:-.511,tilt:.407,rim:.176},
  italia: {x:.372,head:1.043,back:.125,hub:.786,reach:-.372,tilt:.408,rim:.164}
}
const suit=0x1c2434,dark=0x0c1017,ivory=0xf4eada,red=0xe53922,metal=0x858994
const {sin,cos,PI}=Math
type Parts=BufferGeometry[]
function finish(parts:Parts,g:BufferGeometry,dye:number,type=20){
  const n=g.attributes.position.count
  const uv=new Float32Array(n*2),tags=new Float32Array(n*4)
  for(let i=0;i<n;i++){
    uv[i*2]=(dye>>16)/255
    uv[i*2+1]=((dye>>8)&255)/255
    tags[i*4]=type/31.875
    tags[i*4+2]=(dye&255)/255
  }
  g.setAttribute('uv',new BufferAttribute(uv,2))
  g.setAttribute('color',new BufferAttribute(tags,4))
  parts.push(g)
}
function oval(x:number,y:number,z:number,rx:number,ry:number,rz:number){
  return new SphereGeometry(1,14,10).scale(rx,ry,rz).translate(x,y,z)
}

// Cross sections of a full-face helmet. The chin bar extends forward,
// the gasket and the shield follow the curvature of the same shell.
function helmet(){
  const parts:Parts=[]
  type Ring=[y:number,width:number,depth:number,nose:number]
  const shell:Ring[]=[
    [-.141,.087,.119,.038],[-.130,.11,.133,.034],[-.106,.123,.142,.024],
    [-.067,.135,.146,.014],[-.038,.138,.146,.009],[.001,.139,.149,.005],
    [.047,.135,.147,.002],[.082,.125,.134,0],[.107,.109,.119,0],
    [.131,.079,.086,0],[.144,.045,.049,0],[.149,.001,.001,0]
  ]
  const strip=(rings:Ring[],colour:number,scale=1,arc=PI,type=21)=>{
    const xyz:number[]=[],idx:number[]=[]
    const n=36
    rings.forEach(([y,w,d,shift],j)=>{
      for(let k=0;k<=n;k++){
        const a=arc*(k*2/n-1)
        const jaw=Math.max(0,Math.min(1,-y/.124))
        const shield=arc<PI?1-.40*(a/arc)**4:1
        const alpha=a*(arc<PI?1-.092*(y/.06)**4:1)
        xyz.push(sin(alpha)*w*scale,y*shield+.019*jaw*(1-cos(alpha)),
          -cos(alpha)*d*scale-shift)
        if(k&&j){
          const i=j*(n+1)+k
          idx.push(i-n-2,i-1,i-n-1,i-1,i,i-n-1)
        }
      }
    })
    const g=new BufferGeometry()
    g.setAttribute('position',new BufferAttribute(new Float32Array(xyz),3))
    g.setIndex(idx)
    g.computeVertexNormals()
    finish(parts,g,colour,type)
  }
  strip(shell,ivory)
  strip([[-.148,.092,.118,.035],[-.137,.108,.132,.036]],dark)
  strip([[-.11,.123,.143,.026],[-.089,.13,.146,.021]],red,1.015)
  strip([[-.083,.132,.146,.019],[-.073,.135,.146,.016]],suit,1.015)
  strip([[-.051,.137,.147,.012],...shell.slice(4,7),[.061,.133,.144,.001]],dark,1.03,1.58)
  strip([[-.042,.138,.147,.01],shell[5],[.046,.135,.147,.002]],0x161d29,1.05,1.54,22)
  for(const side of [-1,1]){
    finish(parts,new CylinderGeometry(.022,.022,.013,16).rotateZ(PI/2).translate(side*.143,.003,-.004),dark,21)
    finish(parts,new CylinderGeometry(.013,.013,.014,16).rotateZ(PI/2).translate(side*.146,.003,-.004),metal,21)
    finish(parts,new CylinderGeometry(.005,.005,.014,8).rotateZ(PI/2).translate(side*.148,.003,-.004),dark)
    finish(parts,oval(side*.042,.120,-.081,.014,.007,.034).rotateX(-.04),suit,21)
    for(let k=0;k<3;k++){
      const a=side*(.14+k*.071)
      finish(parts,new BoxGeometry(.006,.017,.004).rotateY(-a).translate(.146*sin(a),-.065,-.149*cos(a)-.014),dark,21)
    }
  }
  return mergeGeometries(parts).scale(.92,.945,.964)
}

function jacket(){
  const parts:Parts=[]
  finish(parts,oval(0,-.398,-.068,.195,.258,.126).rotateX(.06),suit)
  finish(parts,oval(0,-.233,0,.215,.099,.102),suit)
  finish(parts,new CylinderGeometry(.081,.096,.117,16).translate(0,-.166,0),dark)
  finish(parts,new TorusGeometry(.092,.015,7,24).rotateX(PI*.5).translate(0,-.167,0),red)
  for(const s of [-1,1]){
    // Run the webbing continuously over the shoulder and down the chest.
    const path=[[.114,-.24,.144],[.116,-.153,.038],[.116,-.147,-.019],
      [.117,-.173,-.083],[.107,-.257,-.163],[.086,-.385,-.207],[.035,-.535,-.21]]
    for(let j=1;j<path.length;j++){
      const [x,y,z]=path[j-1],[u,v,w]=path[j]
      const a=new Vector3((u-x)*s,v-y,w-z)
      const strap=new BoxGeometry(.063,a.length()+.005,.012)
      strap.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,-1,0),a.normalize()))
      finish(parts,strap.translate(s*(x+u)*.5,(y+v)*.5,(z+w)*.5),red)
    }
    finish(parts,new BoxGeometry(.072,.037,.022).rotateX(.31).translate(s*.1,-.303,-.182),dark)
    finish(parts,new BoxGeometry(.047,.008,.023).rotateX(.31).translate(s*.1,-.303,-.185),metal)
  }
  return mergeGeometries(parts)
}

function sleeve(upper:boolean){
  const parts:Parts=[]
  // A unit length along Y, scaled between the actual joints.
  finish(parts,new CylinderGeometry(upper?.055:.041,upper?.077:.058,1,12).translate(0,.5,0),suit)
  finish(parts,oval(0,0,0,upper?.076:.06,.19,upper?.076:.06),suit)
  const r=upper?.076:.049
  finish(parts,new CylinderGeometry(r,r+.002,.073,12).translate(0,upper?.25:.85,0),red)
  finish(parts,new CylinderGeometry(r,r+.001,.027,12).translate(0,upper?.31:.79,0),ivory)
  if(!upper)finish(parts,new CylinderGeometry(.041,.047,.164,12).translate(0,.953,0),dark)
  return mergeGeometries(parts)
}
function glove(){
  const parts:Parts=[]
  finish(parts,oval(.011,0,.016,.043,.063,.043),suit)
  finish(parts,oval(-.027,.022,.012,.019,.038,.024).rotateZ(.24),red)
  for(let j=0;j<4;j++){
    finish(parts,oval(.001,.036-.022*j,-.021,.038,.013,.022),dark)
  }
  finish(parts,oval(.033,.008,.031,.018,.032,.028),red)
  return mergeGeometries(parts)
}
function vintageWheel(){
  const parts:Parts=[]
  finish(parts,new TorusGeometry(seats.lada.rim,.016,8,36),dark)
  finish(parts,new BoxGeometry(.345,.041,.026),suit)
  finish(parts,new BoxGeometry(.125,.073,.043),dark)
  finish(parts,new BoxGeometry(.091,.011,.045),metal)
  return mergeGeometries(parts)
}

const shell=helmet(),torso=jacket(),bicep=sleeve(true),sleeveEnd=sleeve(false),hand=glove(),classic=vintageWheel()
const yAxis=new Vector3(0,1,0)
const axis=new Vector3(),bend=new Vector3()
const turn=new Quaternion()
function segment(mesh:Mesh,from:Vector3,to:Vector3){
  mesh.position.copy(from)
  axis.subVectors(to,from)
  mesh.scale.y=axis.length()
  mesh.quaternion.setFromUnitVectors(yAxis,axis.normalize())
}

class Arm {
  readonly upper:Mesh
  readonly lower:Mesh
  readonly grip:Mesh
  private elbow=new Vector3()
  private wrist=new Vector3()
  private shoulder=new Vector3()
  constructor(group:Group,material:Material,readonly side:number){
    this.upper=new Mesh(bicep,material)
    this.lower=new Mesh(sleeveEnd,material)
    this.grip=new Mesh(hand,material)
    this.grip.scale.x=side
    group.add(this.upper,this.lower,this.grip)
    this.shoulder.set(side*.178,-.222,.003)
  }
  move(seat:Seat,wheel:Quaternion){
    const {side,shoulder,elbow,wrist}=this
    wrist.set(side*seat.rim,0,0).applyQuaternion(wheel)
    wrist.y+=seat.hub-seat.head
    wrist.z+=seat.reach-seat.back
    this.grip.position.copy(wrist)
    this.grip.quaternion.copy(wheel)
    // Two equal links meet in the plane pointing down and out. Project
    // the preferred bend direction perpendicular to the shoulder-hand axis.
    axis.subVectors(wrist,shoulder)
    const height=Math.sqrt(Math.max(0,.327**2-axis.lengthSq()*.25))
    axis.normalize()
    bend.set(side*.38,-1,0)
    bend.addScaledVector(axis,-axis.dot(bend)).normalize()
    elbow.lerpVectors(shoulder,wrist,.5).addScaledVector(bend,height)
    segment(this.upper,shoulder,elbow)
    segment(this.lower,elbow,wrist)
  }
}

/** Reuse the car's lighting and static meshes. Only the joint transforms
 * change as the driver follows the road and catches the rear axle. */
export class Driver {
  readonly root=new Group()
  readonly head:Mesh
  readonly arms:Arm[]
  readonly seat:Seat
  private wheel?:Mesh
  private rotation=new Quaternion()
  private tilt=new Quaternion()
  constructor(id:CarId,material:Material){
    this.root.name='driver'
    this.seat=seats[id]
    const seat=this.seat
    const cabin=new Group()
    cabin.position.set(seat.x,seat.head-.39,seat.back)
    this.head=new Mesh(shell,material)
    this.head.name='helmet'
    cabin.add(this.head,new Mesh(torso,material))
    this.arms=[new Arm(cabin,material,-1),new Arm(cabin,material,1)]
    this.tilt.setFromAxisAngle(xAxis,-seat.tilt)
    if(id==='lada'){
      this.wheel=new Mesh(classic,material)
      this.wheel.position.set(0,seat.hub-seat.head,seat.reach-seat.back)
      cabin.add(this.wheel)
    }
    this.root.add(cabin)
  }
  pose(m:Pose,slip:number){
    this.root.position.y=.39+(m.heave??0)
    this.root.rotation.set(m.pitch,0,m.roll)
    this.head.rotation.set(.026-m.pitch,-clamp(m.steer*.7-slip*.71,-.61,.61),-m.roll*.71,'YXZ')
    this.rotation.copy(this.tilt).multiply(turn.setFromAxisAngle(zAxis,-Math.tanh(m.steer*5.7)*1.1))
    for(const a of this.arms)a.move(this.seat,this.rotation)
    this.wheel?.quaternion.copy(this.rotation)
  }
}
const xAxis=new Vector3(1,0,0),zAxis=new Vector3(0,0,1)

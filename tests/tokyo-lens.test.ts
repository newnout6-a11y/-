import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Matrix4,PerspectiveCamera,Quaternion,Vector3} from 'three'
import {adjustPhoto,blocksDriver,driftPhoto,eyePoint,firstPhoto,launchFov,portraitBoom} from '../src/tokyo/lens'
import {Course} from '../src/tokyo/course'
import {sights} from '../src/tokyo/tour'
import {stopPosition} from '../src/tokyo/navigation'

const bounds=new Box3(new Vector3(-1,0,-2.4),new Vector3(1,2.31,2.4))
const front=new Quaternion()
const eye=new Vector3(0,1.97,6.1),window=new Vector3(0,.83,0)
const occludes=(x:number,z:number)=>blocksDriver(eye,window,new Vector3(x,0,z),front,bounds)

test('portrait launch leaves horizontal room for the whole rear quarter and landscape keeps the close view',()=>{
  for(const aspect of [9/21,390/844,9/16,3/4]){
    const boom=5.49+portraitBoom(aspect,.15,false)
    const yaw=.32
    for(const x of [-1.11,1.11])for(const z of [-2.42,2.42]){
      const lateral=x*Math.cos(yaw)+z*Math.sin(yaw)
      const distance=boom+x*Math.sin(yaw)-z*Math.cos(yaw)
      assert.ok(Math.abs(lateral)<distance*Math.tan(63*Math.PI/360)*aspect)
    }
    assert.ok(portraitBoom(aspect,1,false)>portraitBoom(aspect,0,false))
  }
  assert.equal(portraitBoom(16/9,0,false),0)
  assert.equal(portraitBoom(16/9,1,true),0)
})

test('all eight corners of a long car remain in the frame on the portrait launch arc',()=>{
  for(const ratio of [9/21,390/844,9/16,1,1.2]){
    const camera=new PerspectiveCamera(55,ratio,.3,82000)
    for(let i=0;i<66;i++){
      const theta=.67+i*.037
      camera.position.set(-5.6*Math.sin(theta),2.1,-5.6*Math.cos(theta))
      camera.lookAt(.31,1,-.7)
      camera.updateMatrixWorld()
      camera.fov=launchFov(55,ratio,camera.matrixWorldInverse,new Matrix4(),bounds)
      camera.updateProjectionMatrix()
      assert.ok(camera.fov>=55&&camera.fov<126)
      for(let j=0;j<8;j++){
        const point=new Vector3(j&1?1:-1,j&2?2.31:0,j&4?2.4:-2.4)
        assert.ok(Math.abs(point.project(camera).x)<.915)
      }
    }
  }
})

test('a passing van cannot cover the player or swallow the camera',()=>{
  assert.equal(occludes(0,6.2),true)
  assert.equal(occludes(1.2,4.6),true)
  assert.equal(occludes(1.6,4.6),false)
  assert.equal(occludes(-3.65,5.4),false)
  assert.equal(occludes(0,9.4),false)
  assert.equal(occludes(0,-4.29),false)
  assert.equal(occludes(0,-40),false)
  assert.equal(bounds.min.x,-1,'keep shared GLB bounds unchanged')
})

test('traffic occlusion follows the actual rear or high camera and changing road heading',()=>{
  const rear=new Vector3(0,1.7,-6.6)
  assert.equal(blocksDriver(rear,window,new Vector3(0,0,-5.3),front,bounds),true)
  assert.equal(blocksDriver(rear,window,new Vector3(0,0,5.3),front,bounds),false)
  const high=new Vector3(0,3.92,8.55)
  assert.equal(blocksDriver(high,window,new Vector3(0,0,8),front,bounds),false)
  const r=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),1.32)
  const shift=new Vector3(-421,32,1071)
  const at=(v:Vector3)=>v.clone().applyQuaternion(r).add(shift)
  assert.equal(blocksDriver(at(eye),at(window),at(new Vector3(0,0,5)),r,bounds),true)
  assert.equal(blocksDriver(at(eye),at(window),at(new Vector3(3,0,5)),r,bounds),false)
})

test('the nine pull-in compositions keep the camera inside the guardrail',()=>{
  const track=new Course('pass')
  for(const stop of sights){
    const {s,x}=stopPosition(stop)
    const start=track.at(s,x)
    const shot=firstPhoto(track,s,x,0)
    assert.equal(shot.angle,stop.view)
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16
      const e=eyePoint(track,s,start,a,shot.radius,shot.height)
      let k=s-Math.cos(a)*shot.radius
      for(let j=0;j<4;j++){
        const p=track.at(k)
        k+=(e.x-p.x)*Math.sin(p.heading)-(e.z-p.z)*Math.cos(p.heading)
      }
      const p=track.at(k)
      const lateral=(e.x-p.x)*Math.cos(p.heading)+(e.z-p.z)*Math.sin(p.heading)
      assert.ok(Math.abs(lateral)<=track.edge(k,Math.sign(lateral))-.23,stop.id+' angle '+a)
    }
  }
})

test('a freeze frame shows the outside tyre, respects manual framing and never drops inside a door',()=>{
  assert.ok(driftPhoto(.37,0,0).angle<0)
  assert.ok(driftPhoto(-.37,0,0).angle>0)
  const frame=driftPhoto(.25,.08,.73)
  assert.ok(Math.abs(frame.angle-.81)<1e-6)
  const down=adjustPhoto(frame,40,-3,-30)
  const high=adjustPhoto(frame,-40,3,30)
  for(const photo of [down,high])assert.ok(Math.abs(photo.angle)<=Math.PI)
  assert.equal(down.fov,19)
  assert.equal(high.fov,82)
  assert.equal(down.height,.52)
  assert.equal(high.height,6.8)
  assert.equal(frame.fov,42)
  const track=new Course('pass')
  for(const s of [45,99,754,942,3101,6795])for(const side of [-1,1]){
    const p=track.at(s,(track.edge(s,side)-1)*side)
    for(let i=0;i<64;i++){
      const a=eyePoint(track,s,p,i*Math.PI/32,frame.radius,down.height)
      assert.ok(Math.hypot(a.x-p.x,a.y-p.y-.7,a.z-p.z)>3,'camera clips at '+s)
    }
  }
})

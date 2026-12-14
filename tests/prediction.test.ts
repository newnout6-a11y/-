import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier2d-compat'
import { Race } from '../src/simulation/race'
import { standardEntry } from '../src/simulation/entry'
import { Prediction, remotePose } from '../src/net/prediction'
import { frame, restoreCar, snapshotCar } from '../src/net/state'
import { SEND_STEPS, type ClientMessage } from '../src/net/protocol'
import { neutral, type Pose } from '../src/physics/vehicle'
import { serverAddress } from '../src/net/client'

await R.init()

const line = [standardEntry('volna'), standardEntry('briz')]
const throttle = {...neutral(), gas:1}
const braking = {...neutral(), steer:-0.2,brake:1}
const packet = (r:Race,tick:number,ack:number) => frame(r,3,tick,[neutral(),throttle],[0,ack],0)

test('client restores drivetrain, loaded tyres, reverse latch and Rapier velocity before replay',()=>{
 const from=new Race(), to=new Race()
 try{
   for(const r of [from,to])r.reset('sprint','racing',line,1)
   for(let i=0;i<172;i++)from.stepMany([neutral(),i<160?throttle:braking])
   const state=snapshotCar(from.me)
   assert.ok(from.me.blockedReverse&&from.me.steerAngle<0)
   restoreCar(to.me,state)
   assert.deepEqual(snapshotCar(to.me),state)
   for(let i=0;i<45;i++){
     for(const r of [from,to]) r.stepMany([neutral(),braking])
     assert.ok(Math.abs(from.me.speed-to.me.speed)<0.001)
     assert.ok(Math.abs(from.me.steerAngle-to.me.steerAngle)<0.0001)
     assert.equal(to.me.blockedReverse,true)
     assert.equal(to.me.gear,from.me.gear)
     assert.ok(Math.hypot(from.me.x-to.me.x,from.me.y-to.me.y)<0.001)
   }
   restoreCar(to.me,state,false)
   assert.ok(!to.me.body.isEnabled())
   restoreCar(to.me,state)
   assert.ok(to.me.body.isEnabled())
 }finally{from.world.free();to.world.free()}
})
test('client acknowledges only server data, replays the unconfirmed suffix and ignores stale frames',()=>{
 const server=new Race(), local=new Race()
 try{
   for(const r of [server,local])r.reset('sprint','racing',line,1)
   const sent:ClientMessage[]=[]
   const predict=new Prediction(local,m=>sent.push(m))
   predict.restart(3,300)
   const first=packet(server,300,300)
   assert.ok(predict.accept(first))
   for(let i=0;i<13;i++)predict.tick(throttle)
   assert.equal(sent.length,3)
   assert.deepEqual(sent[0],{type:'input',round:3,first:301,commands:Array(SEND_STEPS).fill(throttle)})
   for(let i=0;i<6;i++)server.stepMany([neutral(),throttle])
   const update=packet(server,306,306)
   assert.ok(predict.accept(update))
   assert.equal(predict.report().pending,7)
   assert.equal(predict.report().replayed,7)
   for(let i=0;i<7;i++)server.stepMany([neutral(),throttle])
   assert.ok(Math.abs(server.me.speed-local.me.speed)<.001)
   assert.ok(!predict.accept(update))
   assert.ok(!predict.accept(first))
   assert.ok(!predict.accept({...update,round:1,tick:9876}))
   assert.ok(!predict.accept({...update,cars:[],tick:313}))
   const authored=packet(server,313,313)
   server.progress.laps.push(33)
   assert.equal(authored.progress[1].laps.length,0)
   assert.ok(predict.accept(authored))
   assert.equal(predict.report().pending,0)
   predict.clear(true)
   assert.deepEqual(sent.slice(-2),[{type:'input',round:3,first:313,commands:[throttle]},{type:'reset',round:3}])
   assert.equal(local.progress.next,1)
   for(let i=0;i<80;i++)predict.tick(throttle)
   assert.ok(predict.report().stale)
   assert.equal(predict.report().pending,0)
   assert.equal(sent.at(-1)?.type,'clear')
   assert.equal(sent.filter(m=>m.type==='clear').length,1)
   predict.restart(3,421)
   predict.accept(packet(server,450,421))
   predict.tick(throttle)
   assert.equal(predict.report().seq,422)
   assert.ok(!predict.report().stale)
   local.pause(true)
   predict.tick(throttle)
   assert.equal(predict.report().seq,422)
   const end=packet(server,456,421)
   end.phase='finish'
   end.progress[1].finish=33
   assert.ok(predict.accept(end))
   assert.equal(local.progress.finish,33)
   assert.equal(predict.report().pending,0)
   assert.equal(local.paused,false)
   assert.equal(local.me.body.isEnabled(),false)
 }finally{server.world.free();local.world.free()}
})
test('remote poses take the short angle, hold an endpoint and snap across a large reset',()=>{
 const p:Pose={x:0,y:0,h:Math.PI-.1,s:8,spin:0,pitch:0,roll:0}
 const q={...p,x:2,h:-Math.PI+.1,s:10}
 const b=[{tick:18,poses:[p]},{tick:24,poses:[q]}]
 assert.equal(remotePose([],0,0),null)
 assert.equal(remotePose(b,10,0),p)
 assert.equal(remotePose(b,27,0),q)
 assert.equal(remotePose(b,21,0)?.x,1)
 assert.ok(Math.abs(remotePose(b,21,0)!.h-Math.PI)<1e-6)
 q.x=18
 assert.equal(remotePose(b,21,0),q)
})
test('the server setting accepts a local origin or an explicit WebSocket address',()=>{
 const base='https://game.invalid/online/'
 assert.equal(serverAddress('',base),'wss://game.invalid/ws')
 assert.equal(serverAddress('http://192.168.1.22:8788',base),'ws://192.168.1.22:8788/ws')
 assert.equal(serverAddress('wss://play.invalid/ws',base),'wss://play.invalid/ws')
 for (const value of ['ws://host/other','file:///ws','http://user:pass@host/ws','ws://host/ws?token=1'])assert.throws(()=>serverAddress(value,base))
})

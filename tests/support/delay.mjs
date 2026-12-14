import {WebSocket,WebSocketServer} from 'ws'
import {once} from 'node:events'

// This loopback hop delays complete WebSocket messages in *stream* order.
// One alarm per direction. Separate timers can reorder a flush followed by a
// clear (or two inputs in the same long frame), unlike an actual WS stream.
export async function delayProxy(base,oneWay=50){
 const upstream=new URL('/ws',base)
 upstream.protocol='ws:'
 const server=new WebSocketServer({host:'127.0.0.1',port:0,perMessageDeflate:false})
 await once(server,'listening')
 const links=[]
 const timings=[]
 const metrics={up:0,down:0,bytes:0,commands:0,frames:0,held:0,discontinuities:[]}
 let seed=43
 const jitter=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
 server.on('connection',peer=>{
   const game=new WebSocket(upstream,{perMessageDeflate:false})
   const id=links.push({peer,game})-1
   const forward=(from,to,way)=>{
     let timer,previous,round
     const queue=[]
     const drain=()=>{
       timer=undefined
       if(to.readyState!==WebSocket.OPEN)return
       while(queue.length){
         const msg=queue[0],now=performance.now()
         if(msg.target-now>.6){
            timer=setTimeout(drain,Math.max(1,msg.target-now))
            return
         }
         queue.shift()
         if(msg.m.type==='input'){
            if(round===msg.m.round&&previous!==msg.m.first)metrics.discontinuities.push([id,previous,msg.m.first])
            round=msg.m.round
            previous=msg.m.first+msg.m.commands.length
         }
         to.send(msg.text)
         timings.push(now-msg.now)
       }
     }
     if(to.readyState===WebSocket.CONNECTING)to.once('open',drain)
     from.on('message',data=>{
       const now=performance.now(),target=now+oneWay+(oneWay>0?jitter()*16-8:0)
       const text=data.toString(),m=JSON.parse(text)
       if(m.type==='input')metrics.commands++
       if(m.type==='frame'){metrics.frames++;metrics.bytes+=data.length}
       metrics[way]++
       if(queue.length&&queue.at(-1).target>target)metrics.held++
       queue.push({now,target,text,m})
       if(!timer)drain()
     })
     from.on('close',()=>{
       clearTimeout(timer)
       queue.length=0
       if(to.readyState<=WebSocket.OPEN)to.terminate()
     })
     from.on('error',()=>from.terminate())
   }
   forward(peer,game,'up')
   forward(game,peer,'down')
 })
 return {
   url:'ws://127.0.0.1:'+server.address().port+'/ws',
   cut(index){links[index].peer.terminate()},
   report(){return {...metrics,oneWayMs:timings.reduce((s,x)=>s+x,0)/timings.length}},
   async close(){
     for(const {game,peer} of links){game.terminate();peer.terminate()}
     await new Promise(ok=>server.close(ok))
   }
 }
}

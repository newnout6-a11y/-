import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {request} from './keys.mjs'
import {game,browserOptions,watch,waitValue,read} from './support/game.mjs'
import {delayProxy} from './support/delay.mjs'
const service=await game()
const base=service.url
const ring=process.argv.includes('--ring')
const out=process.env.LIVEN_OUT||'output/v2/network'
const ds=process.argv.includes('--local')?[0]:process.argv.includes('--lag')?[50]:[0,50]
const pause=ms=>new Promise(ok=>setTimeout(ok,ms))
const viewport={width:Number(process.env.LIVEN_WIDTH)||1280,height:Number(process.env.LIVEN_HEIGHT)||720}
const metricScript=()=>{
 window.samples=[]
 let last=0
 requestAnimationFrame(function frame(t){
   const q=document.querySelector('#telemetry')?.textContent
   if(q&&last){
     const s=JSON.parse(q)
     if(s.net?.round===1&&s.net?.connected&&s.net?.tick&&s.t<10)window.samples.push([s.net.tick,t-last,s.width,s.height,s.quality,s.net.rtt])
   }
   last=t
   requestAnimationFrame(frame)
 })
}
const stats=raw=>{
 const run=raw.filter(([tick])=>tick>55&&tick<1420)
 const times=run.map(x=>x[1]).sort((a,b)=>a-b)
 const pings=run.map(x=>x[5]).filter(Number.isFinite).sort((a,b)=>a-b)
 return {samples:run.length,meanFPS:1000*run.length/times.reduce((a,b)=>a+b,0),p95:times[Math.floor(.95*times.length)],buffer:run.at(-1)?.slice(2,4),rtt:pings[Math.floor(pings.length/2)]}
}
async function scenario(delay){
 const proxy=await delayProxy(base,delay)
 const dir=out+'/'+(ring?'ring':'sprint')+(delay?'100':'0')
 await mkdir(dir,{recursive:true})
 const clients=[],errors=[],samples=[],keys=[],events=[]
 const shots=[]
 const current=[new Set(),new Set()]
 const release=async i=>{
   for(const key of [...current[i]])await clients[i].p.keyboard.up(key)
   current[i].clear()
 }
 const get=async()=>Promise.all(clients.map(x=>read(x.p)))
 const log=(event,detail)=>{events.push({event,detail});console.log(event,detail??'')}
 try{
   for(const [i,name]of ['Ира','Макс'].entries()){
     const browser=await chromium.launch(browserOptions)
     const context=await browser.newContext({viewport})
     const p=await context.newPage()
     clients.push({browser,context,p})
     watch(p,errors)
     p.setDefaultTimeout(12000)
     await p.addInitScript(metricScript)
     await p.goto(new URL('/online/?check=manual',base).href)
     await p.fill('#nickname',name)
     await p.selectOption('#netCar',i?'briz':'volna')
     await p.click('#serverOptions summary')
     await p.fill('#address',proxy.url)
   }
   const [a,b]=clients.map(x=>x.p)
   await a.selectOption('#netMode',ring?'race':'sprint')
   await a.click('#create')
   await a.locator('#lobbyCode').waitFor()
   const code=await a.innerText('#lobbyCode')
   assert.equal(code.length,5)
   await b.fill('#code',code==='WRNG7'?'ABCDE':'WRNG7')
   await b.click('#join')
   await b.waitForFunction(()=>document.querySelector('#netStatus')?.textContent.includes('не найдена'))
   log('wrong code rejected')
   await b.fill('#code',code)
   await b.click('#join')
   const all=fn=>Promise.all(clients.map(({p},i)=>fn(p,i)))
   await all(async p=>{
      await p.waitForFunction(()=>document.querySelectorAll('.lobby-row').length===2&&!document.querySelector('#ready').disabled)
      await p.waitForFunction(()=>document.querySelectorAll('.lobby-row .digits')[1]?.textContent.includes('мс'))
   })
   await a.click('#ready')
   await b.waitForSelector('.lobby-row.is-ready')
   await a.screenshot({path:dir+'/lobby.png'})
   await b.click('#ready')
   await all(p=>waitValue(p,'phase','countdown'))
   const first=await get()
   assert.deepEqual(first.map(s=>s.player),[0,1])
   assert.deepEqual(first.map(s=>s.car),['volna','briz'])
   await all((p,i)=>p.screenshot({path:dir+'/countdown-'+i+'.png'}))
   for(const [i,k] of [[0,'KeyW'],[0,'KeyA'],[1,'KeyD']]){
     await clients[i].p.keyboard.down(k)
     current[i].add(k)
     keys.push([i,0,k,true])
   }
   await all(p=>waitValue(p,'phase','racing'))
   log('racing',first.map(s=>[s.player,s.net.rtt]))
   const command=async(p,i,cmd,s)=>{
      for(const key of ['KeyA','KeyD','KeyS','KeyW']){
        if(current[i].has(key)===!!cmd[key])continue
        if(cmd[key]){await p.keyboard.down(key);current[i].add(key)}
        else {await p.keyboard.up(key);current[i].delete(key)}
        keys.push([i,s.t,key,!!cmd[key]])
      }
   }
   let lost=false,connected=false,passed=false,menu=false,closed=false,reset=false,finished=false,menuTick=0,seenContact=false,blurred=false
   let lastLog=-5,cutAt=0,high=0
   const start=Date.now()
   while(Date.now()-start<(ring?485000:96000)){
     const pair=await get()
     if(!pair.every(s=>s?.net))throw Error('lost telemetry')
     const t=pair[0].net.serverTime??0
     high=Math.max(high,t)
     if(t-lastLog>3){
       log('tick',pair.map(s=>[s.t.toFixed(2),Math.round(s.s),s.d.toFixed(2),Math.round(s.v*3.6),s.net.rtt,s.net.ack,s.net.contacts,s.rank]))
       lastLog=t
     }
     samples.push(pair.map(s=>[s.t,s.s,s.d,s.v,s.rank,s.net.ack,s.net.pending,s.net.rtt,s.net.contacts,s.net.tick,s.net.connected,s.net.order,s.net.finish,s.next,s.lap,s.keys,s.controls,s.net.lastError,s.net.maxJump]))
     if(pair.some(s=>s.net.connected && s.net.seq-s.net.ack>200)) throw Error('stalled ack: '+JSON.stringify([pair.map(s=>s.net),proxy.report()]))
     if(pair.every(s=>s.phase==='finish')){finished=true;break}
     if(!passed&&pair.every(s=>s.net.order?.[0]===0)&&t>.6){
       passed=true
       log('pass seen by both',t)
       shots.push(a.screenshot({path:dir+'/pass.jpg',quality:88}))
     }
     if(!seenContact&&pair.every(s=>s.net.contacts>0)){
       seenContact=true;log('contact',t)
       shots.push(b.screenshot({path:dir+'/contact.jpg',quality:88}))
     }
     if(!menu&&t>4.2){
       menu=true
       await b.keyboard.press('Escape')
       await waitValue(b,'paused',true)
       menuTick=pair[0].net.tick
     }
     if(menu&&!closed&&pair[0].net.tick>menuTick+38){
       assert.ok(pair[1].paused)
       await b.keyboard.press('Escape')
       await waitValue(b,'paused',false)
       closed=true;log('menu did not stop server',t)
       await release(1)
     }
     if(!reset&&t>5.25){
       await b.keyboard.press('KeyR')
       await release(1);reset=true
     }
     if(!blurred&&t>9.65){
       blurred=true
       await b.evaluate(()=>window.dispatchEvent(new Event('blur')))
       await b.waitForFunction(()=>JSON.parse(document.querySelector('#telemetry').textContent).keys.length===0)
       await release(1)
       log('neutral on blur',t)
     }
     if(!lost&&pair[0].s>(ring?1088:2015)){
       lost=true;cutAt=Date.now()
       proxy.cut(0)
       log('socket cut',t)
     }
     if(lost&&!connected&&Date.now()-cutAt>540&&pair[0].net.connected&&pair[0].net.tick>0){
       connected=true
       await release(0)
       log('reconnected',t)
     }
     if(lost&&!pair[0].net.connected)await release(0)
     await all(async(p,i)=>{
       const s=pair[i]
       if(s.paused||!s.net.connected||s.phase!=='racing'||s.net.finish?.[i]!=null)return
       for(const k of [...current[i]])if(!s.keys.includes(k)){await p.keyboard.up(k);current[i].delete(k)}
       const aim=i===0?2.35:-2.18
       const lane=t<1.54?(i===0?-2.54:2.45):aim
       const pace=i===0?.947:.90
       let c=request(s,lane,pace)
       if(i===1&&t<.24)c={KeyD:true,KeyW:false}
       if(i===0&&t<.53)c={KeyW:true,KeyA:true}
       if(Math.abs(s.d)>6.84&&s.v<2&&s.t>9&&s.t%12<.11){
         await p.keyboard.press('KeyR')
         await release(i)
       }
       await command(p,i,c,s)
     })
     await pause(26)
   }
   await Promise.all(shots)
   const last=await get()
   const raw=await all(p=>p.evaluate(()=>window.samples))
   const measured=raw.map(stats)
   const evidence={delay,elapsed:high,passed,seenContact,lost,connected,reset,closed,blurred,finished,measured,traffic:proxy.report(),last,events,errors}
   await writeFile(dir+'/results.json',JSON.stringify(evidence,null,2))
   await writeFile(dir+'/ticks.json',JSON.stringify({samples,keys,raw}))
   console.log('results',last.map(s=>[s.phase,s.net.finish,s.net.gates,s.net.order,s.net.maxError]),measured,proxy.report())
   assert.ok(finished&&last.every(s=>s.net.finish.every(t=>t>0)))
   assert.deepEqual(last[0].net.finish,last[1].net.finish)
   assert.deepEqual(last[0].net.order,last[1].net.order)
   assert.ok(last.every(s=>s.net.gates.every(n=>n===(ring?121:16))))
   assert.ok(last.every(s=>s.net.replayed>0&&s.net.corrections>0&&s.net.frames>1))
   assert.ok(last[1].valid.includes(false))
   assert.deepEqual(proxy.report().discontinuities,[])
   assert.ok(connected&&passed&&closed&&blurred)
   assert.ok(seenContact)
   if(delay)assert.ok(measured.every(m=>m.rtt>=80&&m.rtt<170))
   await all((p,i)=>p.screenshot({path:dir+'/finish-'+i+'.png'}))
   await all(p=>p.locator('#finish [data-act=restart]').click())
   await all(p=>waitValue(p,'phase','countdown'))
   const rematch=await get()
   assert.ok(rematch.every(s=>s.net.round===2&&s.t===0&&s.next===1))
   log('rematch',rematch.map(s=>s.net.round))
   assert.deepEqual(errors,[])
   await writeFile(dir+'/results.json',JSON.stringify({...evidence,rematch:rematch.map(s=>s.net.round)},null,2))
 }catch(e){
   for(const [i,c] of clients.entries())await c.p.screenshot({path:dir+'/failure'+i+'.png'}).catch(()=>{})
   await writeFile(dir+'/failed.json',JSON.stringify({samples,keys,events,errors,traffic:proxy.report(),error:String(e)}))
   throw e
 }finally{for(const c of clients)await c.browser.close();await proxy.close()}
}
try{for(const delay of ds)await scenario(delay)}finally{await service.close()}

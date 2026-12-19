import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {availablePort,read,waitValue,watch,withGame} from './support/game.mjs'
const out=process.env.LIVEN_OUT||'output/v2/rejoin'
await mkdir(out,{recursive:true})
const log=[],errors=[]
const note=(step,data)=>{log.push({step,data});console.log(step,data)}
await withGame(async(browser,base)=>{
 const pages=[]
 const all=fn=>Promise.all(pages.map(fn))
 const wait=async(p,sel,txt)=>p.waitForFunction(([sel,txt])=>document.querySelector(sel)?.textContent.includes(txt),[sel,txt])
 const lobby=(p,n)=>p.waitForFunction(n=>document.querySelectorAll('.lobby-row').length===n&&!document.querySelector('#ready')?.disabled,n)
 const enter=async i=>{
    const p=await browser.newPage({viewport:{width:960,height:540}})
    p.setDefaultTimeout(15000)
    pages.push(p)
    watch(p,errors)
    await p.goto(base+'online/?check=manual')
    await p.fill('#nickname','Гость '+i)
    await p.selectOption('#netCar',i%2?'briz':'volna')
    return p
 }
 try{
   const a=await enter(0)
   await a.click('#serverOptions summary')
   await a.fill('#address','ws://127.0.0.1:'+await availablePort()+'/ws')
   await a.click('#create')
   await wait(a,'#netStatus','Server unavailable')
   await a.screenshot({path:out+'/offline.png'})
   await a.click('a.offline')
   await a.waitForSelector('#go')
   assert.equal(new URL(a.url()).pathname,'/events/')
   note('unavailable endpoint and solo fallback',true)
   await a.goto(base+'online/?check=manual')
   await a.fill('#nickname','Гость 0')
   await a.click('#create')
   await lobby(a,1)
   const code=await a.innerText('#lobbyCode')
   await a.reload()
   await lobby(a,1)
   assert.equal(await a.innerText('#lobbyCode'),code)
   for(let i=1;i<4;i++){
     const p=await enter(i)
     await p.fill('#code',code)
     await p.click('#join')
     await lobby(p,i+1)
   }
   await all(p=>lobby(p,4))
   await a.screenshot({path:out+'/four.png'})
   await all(p=>p.click('#ready'))
   await all(p=>waitValue(p,'phase','countdown'))
   const first=await all(read)
   assert.deepEqual(first.map(s=>s.player),[0,1,2,3])
   assert.ok(first.every(s=>s.opponents.length===3&&s.net.round===1))
   note('four drivers',first.map(s=>s.car))
   const last=pages[3]
   await last.keyboard.down('KeyW')
   await waitValue(last,'phase','racing')
   await last.waitForFunction(()=>JSON.parse(document.querySelector('#telemetry').textContent).v>9)
   const before=await read(last)
   await last.reload()
   await waitValue(last,'phase','racing')
   await last.keyboard.up('KeyW')
   const after=await read(last)
   assert.ok(after.net.connected&&after.net.tick>before.net.tick&&after.net.round===1)
   assert.equal(after.player,3)
   assert.equal(after.controls.gas,0)
   assert.equal(after.keys.length,0)
   assert.ok(after.s>before.s-3)
   note('reload after driving',{seat:after.player,tick:[before.net.tick,after.net.tick],gas:after.controls.gas})
   await last.keyboard.down('KeyW')
   await last.waitForFunction(n=>JSON.parse(document.querySelector('#telemetry').textContent).net.ack>n+18,after.net.seq)
   await last.keyboard.up('KeyW')
   await last.screenshot({path:out+'/restored.png'})
   await pages[2].goto(base+'profile/?check=manual')
   await pages[2].waitForSelector('#history')
   await pages[2].goBack()
   await waitValue(pages[2],'phase','racing')
   assert.equal((await read(pages[2])).player,2)
   note('page back restores seat',2)
   await pages[1].keyboard.press('Escape')
   await pages[1].click('#pauseScreen [data-act=menu]')
   await pages[1].waitForSelector('#create')
   await a.waitForFunction(()=>JSON.parse(document.querySelector('#telemetry').textContent).net.dnf[1])
   assert.ok((await read(a)).net.connected)
   assert.equal((await read(last)).player,3)
   note('explicit leave marks DNF, stable seats',(await read(a)).net.dnf)
   assert.deepEqual(errors,[])
 } catch(e){
   await all((p,i)=>p.screenshot({path:out+'/failure-'+i+'.png'}).catch(()=>{}))
   throw e
 } finally{await writeFile(out+'/report.json',JSON.stringify({log,errors},null,2))}
})

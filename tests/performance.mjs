import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {cpus,release} from 'node:os'
import {withGame,read,waitValue,watch} from './support/game.mjs'

const out=process.env.LIVEN_OUT||'output/v2/performance'
const length=Number(process.env.LIVEN_SAMPLE_MS)||11000
const screen={width:1920,height:1080}
const screens=[screen,{width:1440,height:900},{width:1366,height:768},{width:844,height:390}]
await mkdir(out,{recursive:true})
const errors=[],entries=[],memory=[]
const percentile=(v,p)=>v[Math.min(v.length-1,Math.ceil(v.length*p)-1)]
async function sample(page,scenario,ms=length){
 const records=await page.evaluate(duration=>new Promise(done=>{
    const samples=[]
    const canvas=document.querySelector('#world,#garage-canvas')
    const hud=document.querySelector('#telemetry')
    let first=0,last=0
    const collect=now=>{
      if(!first) first=now
      if(last){
         const data=hud?JSON.parse(hud.textContent):null
         samples.push([now-last,canvas?.width??0,canvas?.height??0,data?.quality,data?.s,data?.drops,data?.mirror,data?.calls,data?.triangles])
      }
      last=now
      if(now-first>=duration)done(samples)
      else requestAnimationFrame(collect)
    }
    requestAnimationFrame(collect)
 }),ms)
 const t=records.map(r=>r[0]).sort((a,b)=>a-b)
 const sum=t.reduce((a,b)=>a+b,0)
 const counts={}
 for(const [,w,h,q]of records){
   const size=w+'×'+h+(typeof q==='number'?' Q'+q:'')
   counts[size]=(counts[size]||0)+1
 }
 const frames=t.length
 const result={
  scenario,viewport:page.viewportSize(),dpr:await page.evaluate(()=>devicePixelRatio),frames,duration:sum/1000,
  fps:1000*frames/sum,p50:percentile(t,.5),p95:percentile(t,.95),p99:percentile(t,.99),max:t.at(-1),
  slow: t.filter(x=>x>25).length,counts,
  from:records[0][4],to:records.at(-1)[4],drops:Math.max(...records.map(r=>r[5]||0)),
  mirrors:(records.at(-1)[6]||0)-(records[0][6]||0),
  peakCalls:Math.max(...records.map(r=>r[7]||0)),peakTriangles:Math.max(...records.map(r=>r[8]||0))
 }
 entries.push(result)
 console.log(scenario,frames,'fps',result.fps.toFixed(2),'p95',result.p95.toFixed(2),counts,'mirror frames',result.mirrors)
 await writeFile(out+'/'+scenario+'.json',JSON.stringify({result,records}))
 assert.ok(Number.isFinite(result.fps)&&result.frames>=100)
 if(scenario.startsWith('cabin'))assert.ok(result.mirrors>ms*.005)
 if(scenario==='rain')assert.ok(result.drops>10)
}
async function garage(browser,base){
 const p=await browser.newPage({viewport:screen})
 watch(p,errors)
 const cdp=await p.context().newCDPSession(p)
 await cdp.send('Performance.enable')
 const report=()=>p.evaluate(()=>JSON.parse(document.querySelector('#garage-canvas').dataset.report))
 const open=async()=>{
    await p.waitForFunction(()=>document.querySelector('#garage-canvas')?.dataset.report)
    await p.waitForTimeout(425)
 }
 const measure=async(stage)=>{
    await cdp.send('HeapProfiler.collectGarbage')
    const map=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]))
    const count=await cdp.send('Memory.getDOMCounters')
    const stats={stage,heapMiB:map.JSHeapUsedSize/1048576,documents:count.documents,nodes:count.nodes,canvas:await p.locator('canvas').count(),gpu:(await report()).memory}
    memory.push(stats)
    console.log(stage,stats.heapMiB.toFixed(2),'MiB',stats.gpu,'docs',stats.documents)
    assert.equal(stats.canvas,1)
 }
 await p.goto(base+'garage/?check=manual')
 await open()
 await p.waitForTimeout(1400)
 await sample(p,'garage')
 const switchTo=async car=>{
   await p.click('[data-car='+car+']')
   await p.waitForFunction(c=>JSON.parse(document.querySelector('#garage-canvas').dataset.report).car===c,car)
 }
 await switchTo('briz')
 await switchTo('volna')
 await measure('both')
 for(let j=0;j<16;j++)await switchTo(j%2?'volna':'briz')
 await measure('switched')
 assert.deepEqual(memory[1].gpu,memory[0].gpu)
 for(let j=0;j<6;j++){
   await p.click('header a[href*="/profile/"]')
   await p.waitForSelector('#history')
   await p.click('header a[href*="/garage/"]')
   await open()
   await switchTo('briz')
   await switchTo('volna')
   await measure('entry-'+(j+1))
 }
 assert.deepEqual(memory.at(-1).gpu,memory[0].gpu)
 assert.ok(memory.at(-1).heapMiB<memory[2].heapMiB+5,'Garage JS heap grew by more than 5 MiB')
 await p.close()
}
await withGame(async(browser,base)=>{
 const host={browser:browser.version(),os:release(),cpu:cpus()[0].model,ms:length}
 const save=()=>writeFile(out+'/profile.json',JSON.stringify({host,entries,memory,errors},null,2))
 try{
   const idle=await browser.newPage({viewport:screen})
   await sample(idle,'idle',Math.min(length,8000))
   await idle.close()
   for(const [i,viewport] of screens.entries()){
     const mobile=i===3
     const p=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1})
     watch(p,errors)
     await p.goto(base+'?check=pilot')
     await waitValue(p,'phase','menu')
     if(!i)host.renderer=await p.getAttribute('#telemetry','data-renderer')
     await p.click('#menu [data-act=settings]')
     await p.fill('#density',i?'100':'60')
     await p.selectOption('#quality','auto')
     await p.getByRole('button',{name:'Готово'}).click()
     await p.click('#ignite')
     await waitValue(p,'phase','racing')
     await p.waitForTimeout(1850)
     const ms=i?Math.min(6200,length):length
     const suffix=i?'-'+viewport.width:''
     await sample(p,'behind'+suffix,ms)
     await p.keyboard.press('KeyC')
     await p.keyboard.press('KeyC')
     await waitValue(p,'camera','cabin')
     await p.waitForTimeout(900)
     await sample(p,'cabin'+suffix,ms)
     if(!i){
       await p.keyboard.press('Escape')
       await p.click('#pauseScreen [data-act=settings]')
       await p.fill('#density','100')
       await p.selectOption('#camSelect','hood')
       await p.getByRole('button',{name:'Готово'}).click()
       await p.click('#pauseScreen [data-act=resume]')
       await waitValue(p,'camera','hood')
       await p.waitForTimeout(450)
       // A fresh race keeps the heavy-rain window clear of the tunnel roof.
       await p.keyboard.press('Escape')
       await p.click('#pauseScreen [data-act=restart]')
       await waitValue(p,'phase','racing')
       await p.waitForTimeout(1900)
       await sample(p,'rain')
     }
     assert.ok((await read(p)).s>50)
     await p.close()
     await save()
   }
   await garage(browser,base)
   assert.deepEqual(errors,[])
 }finally{await save()}
})

// Optional real-time capture. Chrome composites the game, including the HUD.
// Fork the final game mix to an isolated stream. No system audio or microphone.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {play} from './keys.mjs'
import {withGame,watch,waitValue} from './support/game.mjs'
const out=process.env.LIVEN_OUT||'output/v2/capture'
const width=Number(process.env.LIVEN_WIDTH)||1440
const height=Number(process.env.LIVEN_HEIGHT)||810
await mkdir(out+'/frames',{recursive:true})
const file=n=>String(n).padStart(5,'0')+'.jpg'
const errors=[],frames=[],writes=[]
await withGame(async(browser,base)=>{
  const p=await browser.newPage({viewport:{width,height}})
  const cdp=await p.context().newCDPSession(p)
  watch(p,errors)
  await p.addInitScript(()=>{
    const original=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(to,...rest){
       const value=original.call(this,to,...rest)
       if(to===this.context.destination&&!window.liveAudio){
          const dest=this.context.createMediaStreamDestination()
          original.call(this,dest)
          const recorder=new MediaRecorder(dest.stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:160000})
          const chunks=[]
          const start=(performance.timeOrigin+performance.now())/1000
          recorder.ondataavailable=e=>chunks.push(e.data)
          window.liveAudio={start,stop:()=>new Promise(resolve=>{
             const end=(performance.timeOrigin+performance.now())/1000
             const sound=this.context.currentTime
             recorder.onstop=()=>{
               const reader=new FileReader()
               reader.onload=()=>resolve({data:reader.result.split(',')[1],start,end,sound})
               reader.readAsDataURL(new Blob(chunks,{type:recorder.mimeType}))
             }
             recorder.stop()
          })}
          recorder.start()
       }
       return value
    }
  })
  await p.goto(base+'?check=manual')
  await waitValue(p,'phase','menu')
  await p.evaluate(()=>document.fonts.ready)
  const track=JSON.parse(await p.getAttribute('#telemetry','data-track'))
  const renderer=await p.getAttribute('#telemetry','data-renderer')
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
    void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    const n=frames.length
    frames.push({n,t:metadata.timestamp})
    writes.push(writeFile(out+'/frames/'+file(n),Buffer.from(data,'base64')))
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:width,maxHeight:height,everyNthFrame:2})
  await p.waitForTimeout(1200)
  await p.click('#ignite')
  let next=0
  const switches=[135,276,807,925,1104,1680]
  const marks=[]
  const result=await play(p,{pace:1,stop:1840,onStep:async(s,_keys,press)=>{
    if (s.s>switches[next]){
      await press('KeyC',s)
      next++
    }
  },record:async(name,s)=>{
    const t=await p.evaluate(()=>(performance.timeOrigin+performance.now())/1000)
    marks.push({name,t,s:s.s,simulation:s.t})
  }})
  await cdp.send('Page.stopScreencast')
  const {data,...audio}=await p.evaluate(()=>window.liveAudio.stop())
  await writeFile(out+'/engine.webm',Buffer.from(data,'base64'))
  await Promise.all(writes)
  const {log,samples}=result
  const cabin=samples.filter(s=>s.camera==='cabin')
  const pass=cabin.filter((s,i)=>i&&s.rank<cabin[i-1].rank)
  const summary={width,height,browser:browser.version(),renderer,track,audio,marks,frames:frames.length,fps:(frames.length-1)/(frames.at(-1).t-frames[0].t),end:samples.at(-1).s,events:log.length,peakWall:Math.max(...samples.map(s=>s.wall)),ranks:[...new Set(cabin.map(s=>s.rank))],passes:pass.map(s=>[s.t,s.s,s.rank]),peakAngle:Math.max(...cabin.map(s=>Math.abs(s.wheel))),mirrors:cabin.at(-1)?.mirror,errors}
  await writeFile(out+'/frames.json',JSON.stringify(frames))
  await writeFile(out+'/keys.json',JSON.stringify({summary,log,samples},null,2))
  console.log(summary)
  assert.deepEqual(errors,[])
  assert.ok(audio.end-audio.start>40 && summary.fps>15)
  assert.ok(summary.end>1835 && summary.peakWall<.18)
  assert.ok(cabin.some(s=>s.s>track.ENTRY&&s.s<track.EXIT))
  assert.ok(cabin.some(s=>s.s>track.HAIRPIN))
  assert.ok(cabin.some(s=>s.level>0)&&summary.peakAngle>.1&&summary.mirrors>100)
})

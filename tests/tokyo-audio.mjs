import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

await playtest('audio-check',async({page,boot,press,screen,snap})=>{
  let requests=0
  page.on('request',r=>{if(r.url().endsWith('.mp3'))requests++})
  // Observe the final Web Audio signal before the browser/device mute.
  await page.addInitScript(()=>{
    window.contexts=[]
    window.loops=[]
    window.AudioContext=class extends window.AudioContext {
      constructor(...args){
        super(...args)
        window.contexts.push(this)
      }
      createDynamicsCompressor(){
        const comp=super.createDynamicsCompressor()
        window.meter=this.createAnalyser()
        comp.connect(window.meter)
        return comp
      }
      createBufferSource(){
        const node=super.createBufferSource()
        window.loops.push(node)
        return node
      }
    }
  })
  const rms=async()=>page.evaluate(()=>{
    const a=window.meter
    const samples=new Float32Array(a.fftSize)
    a.getFloatTimeDomainData(samples)
    return Math.sqrt(samples.reduce((v,x)=>v+x*x,0)/samples.length)
  })
  const state=name=>page.waitForFunction(n=>window.contexts.length===1&&window.contexts[0].state===n,name)
  const count=()=>page.evaluate(()=>window.contexts.length)
  const prefs=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tokyo.driving.v1')).prefs)
  await boot()
  assert.equal(await count(),0,'the player should never claim audio on load')
  await press('sound')
  assert.equal((await prefs()).sound,false)
  await press('play')
  await screen('drive')
  await page.waitForTimeout(1450)
  assert.equal(await count(),0,'a muted start does not unlock audio')
  assert.equal(requests,0)
  await page.keyboard.press('KeyM')
  await state('running')
  await page.waitForFunction(()=>window.loops.filter(n=>n.loopStart>0).length===8)
  const buffers=await page.evaluate(()=>window.loops.filter(n=>n.loopStart>0).map(n=>[n.loopStart,n.loopEnd,n.buffer.duration]))
  for(const [a,b,d] of buffers)assert.ok(a>0&&a<b&&b<d)
  await page.waitForTimeout(980)
  const idle=await rms()
  assert.ok(idle>.0001&&idle<.5,'idle RMS '+idle)
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1700)
  const load=await rms()
  await page.keyboard.up('KeyW')
  assert.ok(load>idle&&load<.6,'engine under load '+load+' idle '+idle)
  await page.keyboard.press('KeyM')
  await state('suspended')
  assert.equal((await prefs()).sound,false)
  await press('sound')
  await state('running')
  await press('pause')
  await state('suspended')
  await press('settings')
  await screen('options')
  const volume=page.locator('[data-channel="volume"]')
  await volume.fill('17')
  await volume.press('ArrowRight')
  await page.locator('[data-channel="effects"]').fill('0')
  await page.locator('[data-channel="motor"]').fill('0')
  await page.locator('[data-channel="road"]').fill('0')
  assert.equal((await prefs()).volume,.18)
  await snap('settings')
  await press('controls')
  await state('suspended')
  await press('back')
  await press('back')
  await press('resume')
  await screen('drive')
  await state('suspended')
  await press('pause')
  await press('settings')
  await page.locator('[data-channel="road"]').fill('54')
  await press('back')
  await press('resume')
  await state('running')
  assert.equal(requests,1)
  await page.waitForTimeout(800)
  const road=await rms()
  assert.ok(road>0&&road<load)
  console.log('Web Audio RMS',{idle,load,road},'one context, one recording request, pause and mute verified')
  await boot()
  assert.equal((await prefs()).volume,.18)
  assert.equal((await prefs()).road,.54)
  assert.equal((await prefs()).motor,0)
  assert.equal(await count(),0)
})

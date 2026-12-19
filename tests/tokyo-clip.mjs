import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

// Three seconds of a moving orange square. The small VP8 fixture allows
// the same check on machines without a working MediaRecorder encoder.
await playtest('clip-check',async({page,boot,press,screen,snap})=>{
  // Install Chrome's chooser interception before the first keyboard event.
  const selected=[]
  page.on('filechooser',file=>selected.push(file))
  await boot()
  await press('sound')
  await press('play')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
  const bytes=readFileSync(new URL('./support/tokyo-clip.webm',import.meta.url))
  const sent=[]
  page.on('request',req=>{
    if(req.method()!=='GET'||req.url().includes('test-clip'))sent.push(req.method())
  })
  const choose=async(start,valid=true)=>{
    const pending=page.waitForEvent('filechooser')
    await start()
    const pick=await pending
    await pick.setFiles({name:'test-clip.webm',mimeType:'video/webm',buffer:valid?bytes:Buffer.from('invalid')})
  }
  await choose(()=>page.keyboard.press('KeyV'))
  await screen('drive')
  const video=page.locator('.clip video')
  const playing=()=>page.waitForFunction(()=>{
    const v=document.querySelector('.clip video')
    return v.videoWidth===320&&!v.paused&&v.currentTime>.077
  })
  await playing()
  assert.ok((await video.getAttribute('src')).startsWith('blob:'))
  await page.keyboard.press('KeyV')
  assert.ok(await video.evaluate(v=>v.paused))
  await page.keyboard.press('KeyV')
  await playing()
  const initial=await video.boundingBox()
  const x=initial.x+initial.width*.5,y=initial.y+25
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x-290,y+58,{steps:8})
  await page.mouse.up()
  const moved=await video.boundingBox()
  assert.ok(moved.x<initial.x-250&&moved.y>initial.y+40)
  assert.ok(Math.abs(await page.evaluate(()=>window.__touge.snapshot.orbit)-.32)<.01)
  const buttons=page.locator('.clip button')
  await buttons.nth(1).click()
  assert.equal(await video.evaluate(v=>v.muted),true)
  await buttons.nth(2).click()
  assert.ok((await video.boundingBox()).width>initial.width)
  await page.setViewportSize({width:390,height:844})
  // Wait for the resize listener and WebGL canvas to see the new viewport.
  await page.waitForFunction(()=>document.querySelector('#game').width===390)
  const phone=await video.boundingBox()
  assert.ok(phone.x>0&&phone.y>0&&phone.x+phone.width<390&&phone.y+phone.height<844)
  await page.keyboard.down('KeyW')
  await page.waitForFunction(()=>window.__touge.snapshot.speed>12)
  await page.keyboard.up('KeyW')
  await playing()
  const hint=await page.locator('#lesson').boundingBox(),speed=await page.locator('.driver').boundingBox()
  assert.ok(hint.y+hint.height<speed.y,'Hints overlap the instruments in a narrow window')
  await snap('watch')
  await page.keyboard.press('Escape')
  await screen('pause')
  assert.ok(await video.evaluate(v=>v.paused))
  await press('resume')
  await playing()
  await buttons.nth(3).click()
  assert.equal(await video.getAttribute('src'),null)
  assert.equal(await video.isVisible(),false)
  await press('pause')
  await choose(()=>press('clip'),false)
  await page.waitForSelector('.toast')
  await screen('pause')
  assert.equal(await video.getAttribute('src'),null)
  assert.equal(selected.length,2)
  assert.deepEqual(sent,[])
  console.log('Local clip play, drag, resize, sound, close, error and suspension passed')
})

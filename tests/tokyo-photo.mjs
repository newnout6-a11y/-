import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {readFile} from 'node:fs/promises'
import {playtest} from './tokyo-preview.mjs'

await playtest('photo-mode',async({page,folder,boot,press,screen,snap})=>{
  const profile=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tokyo.driving.v1')))
  const shot=()=>page.evaluate(()=>window.__touge.snapshot.photo)
  const save=async(name,width,height)=>{
    const [download]=await Promise.all([page.waitForEvent('download'),press('shutter')])
    assert.match(download.suggestedFilename(),/^TOUGE-r34-.*\.jpg$/)
    const path=resolve(folder,name+'.jpg')
    await download.saveAs(path)
    const info=await page.evaluate(async src=>{
      const img=new Image()
      img.src=src
      await img.decode()
      const c=document.createElement('canvas')
      c.width=64;c.height=36
      const ctx=c.getContext('2d')
      ctx.drawImage(img,0,0,64,36)
      const pixels=ctx.getImageData(0,0,64,36).data
      let light=0,paint=0
      for(let k=0;k<pixels.length;k+=4){
        if(pixels[k]+pixels[k+1]+pixels[k+2]>300)light++
        if(pixels[k+2]>pixels[k]+38&&pixels[k+2]>pixels[k+1]+20)paint++
      }
      return {w:img.width,h:img.height,light,paint}
    },'data:image/jpeg;base64,'+(await readFile(path)).toString('base64'))
    console.log(name,info)
    assert.equal(info.w,width)
    assert.equal(info.h,height)
    assert.ok(info.light>130&&info.paint>18,'empty image or missing blue car')
  }
  await boot()
  await press('sound')
  await press('play')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
  await page.evaluate(()=>{
    const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    key('KeyW',true)
    let phase=0
    function run(){
      const s=window.__touge.snapshot.distance
      if(s>=75&&phase===0){key('KeyD',true);phase++}
      if(s>=77&&phase===1){key('Space',true);phase++}
      if(s>=83&&phase===2){key('Space',false);phase++}
      if(s>=104){
        key('KeyZ',true);key('KeyZ',false)
        key('KeyD',false);key('KeyW',false)
        return
      }
      requestAnimationFrame(run)
    }
    requestAnimationFrame(run)
  })
  await screen('photo')
  await page.waitForFunction(()=>window.__touge.snapshot.photo)
  const at=await page.evaluate(()=>window.__touge.snapshot.distance)
  const initial=await shot()
  const before=await profile()
  await snap('studio')
  await save('drift',1366,768)
  await page.mouse.move(612,340)
  await page.mouse.down()
  await page.mouse.move(415,435,{steps:8})
  await page.mouse.up()
  await page.mouse.wheel(0,-125)
  await page.waitForFunction(f=>window.__touge.snapshot.photo.fov<f,initial.fov)
  const changed=await shot()
  assert.ok(changed.height>initial.height&&Math.abs(changed.angle-initial.angle)>.7)
  await snap('side')
  await press('reset-photo')
  assert.deepEqual(await shot(),initial)
  await page.setViewportSize({width:390,height:844})
  await snap('narrow')
  await save('vertical',390,844)
  await press('compose')
  assert.notEqual((await shot()).angle,initial.angle)
  await snap('front')
  await page.keyboard.press('KeyC')
  assert.deepEqual(await shot(),initial)
  assert.equal(await page.evaluate(()=>window.__touge.snapshot.distance),at)
  const after=await profile()
  assert.equal(after.photos,before.photos+2)
  assert.equal(after.driven,before.driven)
  assert.equal(after.cash,before.cash)
  await page.keyboard.press('Escape')
  await screen('drive')
  await page.waitForFunction(at=>window.__touge.snapshot.distance>at+5,at)
  await press('pause')
  await press('photo')
  await screen('photo')
  await press('back')
  await screen('pause')
  await press('resume')
  await screen('drive')
  await page.waitForFunction(()=>!window.__touge.snapshot.photo)
  console.log('Stopped at',at,'m. Orbit, zoom, JPEG, accounting, pause and resume passed')
})

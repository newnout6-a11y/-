import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

async function launch({boot,screen,press,page}){
  await boot()
  await press('sound')
  await press('play')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
}
await playtest('controls-check',async context=>{
  const {page,snap,press,screen}=context
  await launch(context)
  assert.match(await page.locator('#lesson').textContent(),/V\s+(Видео|Video)/)
  await press('pause')
  await press('settings')
  for(const manual of [false,true]){
    await press('controls')
    await screen('controls')
    const help=await page.locator('.controls p').first().textContent()
    assert.match(help,manual?/дозируй газ|balance the throttle/:/отпусти руль|Release steering/)
    await press('back')
    await press('assist')
  }
  await press('back')
  await press('resume')
  await screen('drive')
  const k=page.keyboard
  // All four DOM key presses originate in the browser driver. The rear
  // camera, steering, throttle and independent rear axle must coexist.
  await k.down('KeyW')
  await page.waitForFunction(()=>window.__touge.snapshot.speed>16)
  await k.down('KeyD')
  await k.down('Space')
  await k.down('KeyB')
  await page.waitForFunction(()=>{
    const q=window.__touge.snapshot,w=q.pose.wheels
    return q.view===3&&q.pose.steer>0&&w[0].speed>10&&w.slice(2).every(v=>Math.abs(v.speed)<.1)
  },undefined,{timeout:1600})
  for(const key of ['KeyB','Space','KeyD','KeyW'])await k.up(key)
  await k.press('KeyX')
  await page.waitForFunction(()=>!window.__touge.snapshot.speed)
  await page.mouse.move(345,356)
  await page.mouse.down()
  await page.mouse.move(730,327,{steps:12})
  await page.mouse.up()
  await page.mouse.wheel(0,150)
  await page.waitForFunction(()=>{
    const q=window.__touge.snapshot
    return q.zoom>.72&&q.orbit>1.4&&q.tilt<-.025
  })
  await snap('orbit')
  await k.down('KeyW')
  await page.waitForFunction(()=>Math.abs(window.__touge.snapshot.orbit)<.04)
  await k.down('KeyJ')
  await page.waitForFunction(()=>window.__touge.snapshot.pose.brake>.9)
  await k.up('KeyJ')
  await page.waitForFunction(()=>window.__touge.snapshot.pose.brake<.1)
  await page.mouse.down({button:'right'})
  await page.waitForFunction(()=>window.__touge.snapshot.pose.brake>.9)
  await page.mouse.up({button:'right'})
  await k.up('KeyW')
  // A mouse reports a second simultaneous button as a pointermove. Releasing
  // one button must not release the other or leave the handbrake latched.
  for(const rightFirst of [false,true]){
    const m=page.mouse
    await k.press('KeyX')
    await page.waitForFunction(()=>window.__touge.snapshot.speed===0&&window.__touge.snapshot.orbit===0)
    await m.move(410,330)
    await m.down({button:rightFirst?'right':'left'})
    await m.down({button:rightFirst?'left':'right'})
    await m.move(610,345,{steps:7})
    await page.waitForFunction(()=>{
      const q=window.__touge.snapshot
      return q.pose.brake>.9&&q.orbit>.47
    },undefined,{timeout:1500})
    await m.up({button:rightFirst?'left':'right'})
    await m.move(701,323,{steps:5})
    await page.waitForFunction(right=>{
      const q=window.__touge.snapshot
      const expected=5.7*(right?200:291)/innerWidth
      return (right?q.pose.brake>.9:q.pose.brake<.1)&&Math.abs(q.orbit-expected)<.012
    },rightFirst,{timeout:1200})
    await m.up({button:rightFirst?'right':'left'})
    await page.waitForFunction(()=>window.__touge.snapshot.pose.brake<.1)
  }
  await k.press('KeyT')
  assert.equal(await page.locator('#speed').isVisible(),false)
  await k.press('KeyT')
  assert.equal(await page.locator('#speed').isVisible(),true)
  console.log('Four keys, orbit, zoom, auto return, J, simultaneous mouse buttons and HUD passed')
})

await playtest('street-controls',async({page,boot,screen,press})=>{
  await boot()
  await press('sound')
  const keys=page.keyboard
  for(const route of ['night','bay']){
    await press('routes')
    if(route==='night')await press('guide-events')
    await press('map-'+route)
    await screen('menu')
    await press('play')
    await screen('drive')
    await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
    assert.equal(await page.evaluate(()=>window.__touge.world.course.id),route)
    await keys.down('KeyW')
    await page.waitForFunction(()=>window.__touge.snapshot.speed>14)
    await keys.up('KeyW')
    await keys.down('KeyS')
    await page.waitForFunction(()=>window.__touge.snapshot.pose.reversing)
    const stop=await page.evaluate(()=>window.__touge.snapshot.distance)
    await page.waitForFunction(s=>window.__touge.snapshot.distance<s-2,stop)
    await keys.up('KeyS')
    await keys.down('KeyW')
    await page.waitForFunction(()=>{
      const q=window.__touge.snapshot
      return !q.pose.reversing&&q.speed>20
    })
    await keys.down('KeyD')
    await keys.down('Space')
    await page.waitForFunction(()=>{
      const q=window.__touge.snapshot
      return q.pose.steer>.07&&q.pose.brake>.9
    })
    const result=await page.evaluate(()=>{
      const q=window.__touge.snapshot
      return {yaw:q.yaw,slip:q.yaw-q.follow,rear:q.pose.wheels.slice(2).map(w=>w.speed),impact:q.impact}
    })
    for(const key of ['Space','KeyD','KeyW'])await keys.up(key)
    console.log(route,'W to S to W, steering with Space',result)
    assert.ok(result.rear.every(speed=>speed>10)&&Math.abs(result.slip)<.1&&!result.impact)
    await press('pause')
    await press('home')
    await screen('menu')
  }
})

await playtest('multitouch-check',async context=>{
  const {page,snap}=context
  await launch(context)
  await snap('phone')
  await page.setViewportSize({width:844,height:390})
  const cdp=await page.context().newCDPSession(page)
  const touch=async(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const button=async(id,action)=>{
    const box=await page.locator('[data-hold="'+action+'"]').boundingBox()
    assert.ok(box&&box.width>=42&&box.height>=34)
    return {id,x:box.x+box.width*.5,y:box.y+box.height*.5}
  }
  const gas=await button(1,'gas'),right=await button(2,'right'),brake=await button(3,'slide')
  await touch('touchStart',gas)
  await page.waitForFunction(()=>window.__touge.snapshot.speed>14)
  await touch('touchStart',gas,right)
  await touch('touchStart',gas,right,brake)
  await page.waitForFunction(()=>{
    const q=window.__touge.snapshot
    return document.querySelectorAll('.tap.on').length===3&&q.pose.steer>0&&
      q.pose.wheels.slice(2).every(w=>Math.abs(w.speed)<.1)
  },undefined,{timeout:1700})
  // CDP takes the changed contact for touchEnd.
  await touch('touchEnd',brake)
  await page.waitForFunction(()=>document.querySelectorAll('.tap.on').length===2&&
    document.querySelector('[data-hold="gas"].on')&&document.querySelector('[data-hold="right"].on'))
  await touch('touchCancel')
  await page.waitForFunction(()=>document.querySelectorAll('.tap.on').length===0)
  await page.keyboard.press('KeyX')
  await page.waitForFunction(()=>window.__touge.snapshot.speed===0)
  await touch('touchStart',{x:265,y:195,id:4})
  await touch('touchMove',{x:494,y:197,id:4})
  await touch('touchEnd')
  await page.waitForFunction(()=>window.__touge.snapshot.orbit>1.3)
  await snap('swipe')
  console.log('Three held fingers, single release, cancel and touch camera passed')
},{touch:true,width:390,height:844})

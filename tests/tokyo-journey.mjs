import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

const profile='tokyo.driving.v1'
await playtest('journey-check',async({page,boot,press,screen,snap})=>{
  const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),profile)
  const ready=async()=>{
    await screen('drive')
    await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
  }
  await boot()
  await press('sound')
  await press('play')
  await ready()
  await page.evaluate(()=>{
    const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    key('KeyW',true)
    let phase=0
    const driver=window.driver={prompt:false,slide:0,smoke:false,impact:0,exit:false}
    function record(){
      const stage=window.__touge,q=stage.snapshot
      const s=q.distance
      const label=document.querySelector('#lesson').textContent
      driver.prompt||=label.includes('пробел')||label.includes('tap Space')
      driver.impact=Math.max(driver.impact,q.impact)
      if(document.querySelector('#arc').classList.contains('visible')){
        driver.slide=Math.max(driver.slide,parseInt(document.querySelector('#drift-metres').textContent))
        driver.smoke||=!!stage.world.vehicles.getObjectByName('tyre smoke')?.visible
      }
      if(phase===0&&s>=75){key('KeyD',true);phase++}
      if(phase===1&&s>=77){key('Space',true);phase++}
      if(phase===2&&s>=83){key('Space',false);phase++}
      if(phase===3&&s>=105){key('KeyD',false);phase++}
      if(s>=157){
        key('KeyW',false);driver.exit=true
      }else requestAnimationFrame(record)
    }
    requestAnimationFrame(record)
  })
  await page.waitForFunction(()=>window.driver.exit)
  const turn=await page.evaluate(()=>window.driver)
  const paid=await read()
  console.log('Keyboard drift',turn,'paid',paid.cash)
  assert.ok(turn.prompt&&turn.smoke&&turn.slide>30&&turn.impact===0)
  assert.ok(paid.cash>=turn.slide-1&&paid.longestDrift===paid.cash)
  await press('pause')
  await snap('bank')
  await press('resume')
  await page.keyboard.press('KeyX')
  await page.keyboard.press('Escape')
  await screen('pause')
  assert.equal((await read()).cash,paid.cash)
  await press('home')
  await screen('menu')
  await press('drift')
  await ready()
  assert.equal(await page.locator('#time').textContent(),'2:05')
  await page.keyboard.press('KeyT')
  assert.equal(await page.locator('#time').isVisible(),false)
  await page.keyboard.press('KeyT')
  await press('pause')
  await press('home')
  await screen('menu')
  await press('free')
  await ready()
  assert.equal(await page.locator('#time').count(),0)
  await press('pause')
  await press('home')
  await screen('menu')
  await boot()
  assert.equal((await read()).longestDrift,paid.cash)
  assert.equal((await read()).outings,2)
  // Set only the wallet, in this test context, to exercise an exact-price purchase.
  await page.evaluate(key=>{
    const p=JSON.parse(localStorage.getItem(key));p.cash=2400
    localStorage.setItem(key,JSON.stringify(p))
  },profile)
  await boot()
  await press('target')
  await screen('garage')
  await press('purchase')
  assert.equal((await read()).cash,2400)
  await press('purchase')
  const bought=await read()
  assert.equal(bought.cash,0)
  assert.equal(bought.selected,'supra')
  assert.equal(bought.goal,'bmw')
  await press('select')
  await screen('menu')
  await press('target')
  await screen('garage')
  await press('play')
  await ready()
  await snap('trial')
  // Complete a real 850 m test drive. This samples the road through the
  // camera packet and taps WASD without setting any game or physics state.
  await page.evaluate(()=>{
    const held=new Set()
    function set(code,down){
      if(held.has(code)===down)return
      if(down)held.add(code)
      else held.delete(code)
      window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    }
    let next=0
    function drive(t){
      if(document.body.dataset.view!=='drive'){
        for(const code of held)set(code,false)
        return
      }
      if(t>=next){
        next=t+80
        const a=window.__touge,q=a.snapshot,road=a.world.course
        const {distance:s,speed:v,place:p}=q
        let bend=.00001
        for(let i=0;i<Math.max(42,v*2.4);i+=3)bend=Math.max(bend,Math.abs(road.at(s+i).bend))
        const target=Math.min(24,Math.sqrt(6.25/bend))
        const aim=road.at(s+Math.max(6,v*.73))
        const gap=Math.atan2(aim.x-p.x,p.z-aim.z)-p.heading-q.yaw
        const turn=Math.atan2(Math.sin(gap),Math.cos(gap))*(1.3+.122*v)
        set('KeyD',turn>.22);set('KeyA',turn<-.22)
        set('KeyW',v<target);set('KeyS',v>target+2.75)
      }
      requestAnimationFrame(drive)
    }
    requestAnimationFrame(drive)
  })
  await page.waitForSelector('body[data-view="trial"]',{timeout:87000})
  await snap('trial-end')
  const tested=await read()
  assert.deepEqual(tested.owned,bought.owned)
  assert.equal(tested.cash,0)
  assert.equal(tested.trials,bought.trials+1)
  assert.equal(tested.driven,bought.driven)
  assert.equal(tested.selected,'supra')
  await press('earn')
  await ready()
  assert.equal(await page.evaluate(()=>window.__touge.world.hero.id),'supra')
  console.log('Reload, timed/free switch, paid Supra and 850 m BMW trial passed')
})

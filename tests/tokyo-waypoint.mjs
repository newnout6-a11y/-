import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

// The turn-in starts at the taper. Brake to a stop in the bay, without
// placing the car, advancing the odometer or modifying a saved profile.
function parkAtFalls(){
  const held=new Set()
  function press(code,on){
    if(held.has(code)===on)return
    if(on)held.add(code)
    else held.delete(code)
    window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code}))
  }
  const {min,max,atan2,sin,cos,sqrt,abs}=Math
  let next=0
  const log=window.arrival={impact:0,done:false}
  function drive(t){
    const stage=window.__touge,road=stage.world.course,q=stage.snapshot
    if(t>=next){
      next=t+72
      const {distance:s,speed:v,place:p}=q
      let bend=.00001
      for(let i=0;i<max(36,v*2.4);i+=3)bend=max(bend,abs(road.at(s+i).bend))
      const target=min(26,sqrt(6.25/bend),sqrt(max(0,8.8*(921-s)))+3)
      const ahead=s+max(6,v*.77)
      const f=max(0,min(1,(ahead-882)/38))
      const aim=road.at(ahead,.87+5.85*f*f*(3-2*f))
      const delta=atan2(aim.x-p.x,p.z-aim.z)-p.heading-q.follow
      const turn=atan2(sin(delta),cos(delta))*(1.3+.12*v)
      const braking=s>921
      press('KeyD',turn>.23&&!braking);press('KeyA',turn<-.23&&!braking)
      press('KeyW',v<target&&!braking);press('KeyS',braking||v>target+1.75)
      // Hold the car in the bay. S alone now continues into reverse.
      press('Space',braking&&v<2)
      log.impact=max(log.impact,q.impact)
      if(braking&&v<.05){
        for(const code of held)press(code,false)
        log.done=true
        return
      }
    }
    requestAnimationFrame(drive)
  }
  requestAnimationFrame(drive)
}

await playtest('waterfall',async({page,boot,press,screen,snap})=>{
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tokyo.driving.v1')))
  const map=async()=>{
    await page.keyboard.press('KeyN')
    await screen('routes')
    await press('stop-1')
  }
  await boot()
  await press('sound')
  await map()
  await snap('trail')
  await press('waypoint')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
  assert.match(await page.locator('#stat').textContent(),/930/)
  assert.match(await page.locator('#mission').textContent(),/водопада|Cascade/)
  await page.evaluate(parkAtFalls)
  await page.waitForFunction(()=>window.__touge.snapshot.distance>825,null,{timeout:72000})
  assert.match(await page.locator('#stat').textContent(),/Справа|Right/)
  await snap('approach')
  await page.waitForFunction(()=>window.arrival.done)
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tokyo.driving.v1')).visited.includes('falls'))
  await snap('unlocked')
  const p=await saved()
  assert.deepEqual(p.visited,['falls'])
  assert.equal(p.cash,280+p.cleanDrift)
  assert.ok(p.driven>901&&p.driven<971)
  const where=await page.evaluate(()=>[window.__touge.snapshot.distance,window.arrival.impact])
  assert.equal(where[1],0)
  console.log('Parked at',where[0],'m, cash',p.cash)
  await press('pause')
  await press('home')
  await screen('menu')
  await boot()
  await map()
  assert.equal(await page.locator('[data-act="stop-1"].stamped').count(),1)
  await press('waypoint')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.distance===930)
  await snap('return')
  await page.keyboard.press('KeyZ')
  await screen('photo')
  await page.waitForFunction(()=>window.__touge.snapshot.photo?.angle===1.439)
  await snap('falls')
  await page.keyboard.press('KeyZ')
  await screen('drive')
  await page.waitForTimeout(1000)
  await press('pause')
  const again=await saved()
  assert.equal(again.cash,p.cash)
  assert.equal(again.driven,p.driven)
  assert.deepEqual(again.visited,p.visited)
  console.log('Navigation, discover, reload, fast travel and single credit passed')
})

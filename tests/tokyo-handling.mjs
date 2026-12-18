import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {playtest} from './tokyo-preview.mjs'

// Read the same pose packet sent to Unity. Drive exclusively via the public
// controls, including handbrake and recovery. No teleport or physics hooks.
await playtest('handling-check',async({page,boot,screen,press,snap,folder})=>{
  await boot()
  await press('sound')
  await press('play')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
  await page.keyboard.down('KeyW')
  await page.waitForFunction(()=>window.__touge.snapshot.speed>15.6)
  await page.evaluate(()=>{
    const stage=window.__touge
    const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    const d=stage.snapshot.distance
    const data=window.telemetry={distance:d,peak:0,locked:false,opposite:false,impact:0,frames:0,done:false}
    let phase=0
    key('KeyA',true)
    function record(){
      const q=stage.snapshot,p=q.pose
      const s=q.distance-d
      const slip=Math.atan2(Math.sin(q.yaw-q.follow),Math.cos(q.yaw-q.follow))
      data.peak=Math.max(data.peak,Math.abs(slip)*180/Math.PI)
      data.locked||=p.wheels[0].speed>10&&p.wheels.slice(2).every(w=>Math.abs(w.speed)<.1)
      data.opposite||=slip<-.09&&p.steer>.05
      data.impact=Math.max(data.impact,q.impact)
      data.frames++
      if(phase===0&&s>=2.2){key('Space',true);phase=1}
      else if(phase===1&&s>=7.4){key('Space',false);key('KeyA',false);phase=2}
      else if(phase===2&&s>=10){key('KeyD',true);phase=3}
      else if(phase===3&&s>=13.8){key('KeyD',false);key('KeyW',false);phase=4}
      if(s>=22||q.impact>.25){
        data.done=true;data.exitSlip=slip;data.speed=q.speed
        return
      }
      requestAnimationFrame(record)
    }
    requestAnimationFrame(record)
  })
  await page.waitForFunction(()=>window.telemetry.peak>15||window.telemetry.done)
  await page.screenshot({path:resolve(folder,'slide.jpg'),quality:96})
  await page.waitForFunction(()=>window.telemetry.done)
  const data=await page.evaluate(()=>window.telemetry)
  console.log('Hairpin entry',data)
  assert.ok(data.locked&&data.opposite&&data.peak>9)
  assert.ok(await page.evaluate(()=>window.__touge.world.vehicles.getObjectByName('tyre marks').visible))
  assert.ok(data.impact<.25&&Math.abs(data.exitSlip)<.18&&data.speed>9)
  await page.keyboard.up('KeyW')
  await page.keyboard.press('KeyX')
  await page.waitForFunction(()=>window.__touge.snapshot.speed===0)
  await page.keyboard.down('KeyW')
  await page.waitForFunction(()=>window.__touge.snapshot.speed>14)
  await page.keyboard.down('KeyA')
  await page.waitForFunction(()=>{
    const world=window.__touge.world
    let loose=false
    world.vehicles.traverseVisible(o=>{if(o.name==='rail')loose=true})
    return loose&&world.sides.group.getObjectByName('damaged guardrail')
  })
  await page.keyboard.up('KeyA')
  await page.keyboard.up('KeyW')
  await page.screenshot({path:resolve(folder,'rail.jpg'),quality:95})
  await page.keyboard.press('KeyX')
  await page.waitForFunction(()=>window.__touge.snapshot.speed===0)
  assert.equal(await page.locator('#speed').textContent(),'0')
  assert.ok(await page.evaluate(()=>!!window.__touge.world.sides.group.getObjectByName('damaged guardrail')))
  await page.keyboard.down('KeyS')
  await page.waitForFunction(()=>window.__touge.snapshot.pose.reversing)
  await page.keyboard.up('KeyS')
  await page.keyboard.press('Escape')
  await screen('pause')
  await press('recover')
  await screen('drive')
  await snap('recovered')
  assert.equal(await page.locator('#gear').textContent(),'1')
  assert.equal(await page.locator('#speed').textContent(),'0')
})

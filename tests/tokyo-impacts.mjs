import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {playtest} from './tokyo-preview.mjs'

await playtest('impacts-check',async({page,boot,press,screen,folder})=>{
  const shot=name=>page.screenshot({path:resolve(folder,name+'.jpg'),quality:96})
  await boot()
  await press('sound')
  for(const mode of ['board','traffic']){
    if(mode==='traffic'){
      await press('routes')
      await press('guide-events')
      await press('map-night')
      await screen('menu')
    }
    await press('play')
    await screen('drive')
    await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
    if(mode==='board')await press('camera')
    await page.keyboard.down('KeyW')
    // Approach the inside edge of the first turnout or stay in lane 1.
    // Only keyboard input. Observe the transforms on the actual scene.
    await page.evaluate(mode=>{
      const {world}=window.__touge,road=world.course,board=mode==='board'
      const smooth=x=>x>=1?1:x<=0?0:x*x*(3-2*x)
      const record=window.strike={count:0,jump:0,peak:0,done:false,seen:0,speed:0,place:0}
      const key=(code,on)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code}))
      let steering=0,last=0,previous=[]
      function frame(){
        const q=window.__touge.snapshot,s=q.distance,v=q.speed
        const look=Math.max(5.3,Math.min(18,v*.58))
        // Keep the approach line up to the board at 37 m. Turning back
        // before it makes the quicker rack steer clear of the impact.
        const x=board?1.81+3.86*smooth((s+look-1)/27)-4.7*smooth((s+look-37)/18):road.lane(1)
        const here=q.place,there=road.at(s+look,x)
        const error=Math.atan2(there.x-here.x,here.z-there.z)-here.heading-q.yaw
        const omega=(q.yaw-last)/Math.max(.008,Math.abs(s-(record.lastS??0))/Math.max(v,.1))
        last=q.yaw
        record.lastS=s
        const turn=error*(1.3+.122*v)-omega*.14
        const input=Math.abs(turn)>.175?Math.sign(turn):0
        if(steering!==input){
          key('KeyA',input<0);key('KeyD',input>0)
          steering=input
        }
        if(board){
          const parts=[]
          world.vehicles.traverseVisible(o=>{
            if(o.name==='board')record.seen++
            if(o.name==='piece')parts.push(o.position.clone())
          })
          record.count=Math.max(record.count,parts.length)
          for(let i=0;i<parts.length;i++)if(previous[i])
            record.jump=Math.max(record.jump,parts[i].distanceTo(previous[i]))
          previous=parts
        }else{
          if(world.traffic.length>0)record.seen++
          record.label=document.querySelector('#points').textContent
        }
        if(q.impact>record.peak){
          record.peak=q.impact;record.speed=v;record.place=s
        }
        if(s>(board?42:215)||(!board&&record.peak>.4)){
          key('KeyW',false);key('KeyA',false);key('KeyD',false)
          record.done=true
          return
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    },mode)
    if(mode==='board'){
      await page.waitForFunction(()=>window.__touge.snapshot.distance>=23)
      await shot('approach')
    }
    await page.waitForFunction(()=>window.strike.done||window.strike.peak>.05,undefined,{timeout:40000})
    await shot(mode)
    await page.waitForFunction(()=>window.strike.done)
    await page.keyboard.up('KeyW')
    const result=await page.evaluate(()=>window.strike)
    console.log(mode,result)
    assert.ok(result.seen>0)
    if(mode==='board'){
      assert.equal(result.count,8)
      assert.ok(result.jump>.02&&result.peak>.05&&result.peak<.25)
      assert.ok(result.place>33&&result.place<36&&result.speed>15)
      await page.keyboard.down('KeyB')
      await shot('debris')
      await page.keyboard.up('KeyB')
      await press('camera')
      await press('camera')
    }else{
      assert.match(result.label,/Контакт|Contact/)
      assert.ok(result.peak>.45&&result.place>170&&result.place<212)
      await page.keyboard.press('KeyX')
      await page.waitForFunction(()=>window.__touge.snapshot.speed===0)
      await shot('grid-return')
    }
    await press('pause')
    await press('home')
    await screen('menu')
  }
})

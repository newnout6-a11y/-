import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

await playtest('drift-finish',async({page,boot,press,screen,snap})=>{
  const profile=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tokyo.driving.v1')))
  await boot()
  await press('sound')
  await press('drift')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
  const before=await profile()
  // Make the same decisions that a player can: sample the road, steer
  // towards the exit, kick the handbrake briefly and balance the throttle.
  // Only keyboard events are sent to the game.
  await page.evaluate(()=>{
    const held=new Set()
    function key(code,on){
      if(held.has(code)===on)return
      if(on)held.add(code)
      else held.delete(code)
      window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code}))
    }
    const {abs,sign,sin,cos,atan2,max,min,sqrt}=Math
    let next=0,began=-90,side=0
    function drive(now){
      if(document.body.dataset.view!=='drive'){
        for(const code of held)key(code,false)
        return
      }
      if(now>=next){
        next=now+68
        const stage=window.__touge,road=stage.world.course
        const {distance:s,place:p,speed:v,yaw,follow}=stage.snapshot
        const centre=road.at(s),aim=road.at(s+max(6,v*.75))
        const offset=(p.x-centre.x)*cos(centre.heading)+(p.z-centre.z)*sin(centre.heading)
        const slide=atan2(sin(yaw-follow),cos(yaw-follow))
        const err=atan2(aim.x-p.x,p.z-aim.z)-p.heading-follow-slide*.12
        const turn=atan2(sin(err),cos(err))*(1.3+.122*v)
        let bend=.00001
        for(let j=0;j<max(32,v*2.3);j+=3) bend=max(bend,abs(road.at(s+j).bend))
        const target=min(29,sqrt(7.5/bend))
        const soon=road.at(s+v*.57).bend
        let steer=abs(turn)>.22?sign(turn):0
        let gas=v<target,brake=v>target+2.75,pull=false
        if(abs(slide)<.07&&abs(offset)<1.8&&v>=13&&v<target+3&&abs(soon)>.007&&s>began+54&&steer===sign(soon)){
          began=s
          side=steer
        }
        if(side){
          const along=s-began
          if(along<5||along<28&&turn*side>-.12&&offset*side<1.2){
            steer=side
            gas=true
            brake=false
            pull=along>=1&&along<5
          }else side=0
        }
        if(!side&&abs(slide)>.15&&turn*slide<0&&abs(turn)<.52)steer=0
        key('KeyD',steer>0);key('KeyA',steer<0)
        key('KeyW',gas);key('KeyS',brake);key('Space',pull)
      }
      requestAnimationFrame(drive)
    }
    requestAnimationFrame(drive)
  })
  await page.waitForSelector('body[data-view="result"]',{timeout:155000})
  await snap('finish')
  const paid=await profile(),record=paid.records.pass
  console.log('Timed Hakone',record,'paid',paid.cash-before.cash)
  assert.ok(record.drift>=350&&record.time>0&&record.time<=125000)
  assert.equal(record.wins,1)
  assert.equal(record.finishes,1)
  assert.equal(record.starts,1)
  assert.ok(paid.stamps.includes('pass')&&paid.pending>400)
  assert.equal(paid.cash,before.cash+paid.pending)
  const objective=page.locator('.results .objective.met')
  assert.match(await objective.innerText(),/Цель выполнена|Goal met/)
  assert.ok((await objective.innerText()).includes(record.drift+' / 350'))
  for(const [width,height] of [[390,844],[320,568],[667,375],[568,320],[1366,768]]){
    await page.setViewportSize({width,height})
    const clipped=await page.locator('.results .receipt, .results button').evaluateAll(nodes=>nodes.filter(el=>{
      const r=el.getBoundingClientRect()
      return r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight
    }).map(el=>el.className))
    await snap('result-'+width)
    assert.deepEqual(clipped,[],width+'x'+height)
  }
  await press('retry')
  await screen('drive')
  assert.equal(await page.locator('#time').textContent(),'2:05')
  // The previous drive can still be the last frame that Unity consumed.
  await page.waitForFunction(()=>window.__touge.snapshot.distance===0&&window.__touge.snapshot.showroom===0)
  assert.equal(await page.evaluate(()=>window.__touge.snapshot.distance),0)
  await press('pause')
  await press('home')
  await screen('menu')
  await boot()
  const saved=await profile()
  assert.equal(saved.records.pass.starts,2)
  assert.equal(saved.records.pass.wins,1)
  assert.equal(saved.records.pass.drift,record.drift)
  assert.equal(saved.pending,0)
  assert.equal(saved.cash,paid.cash)
  console.log('Finish, daily bonus, retry and single payout after reload passed')
})

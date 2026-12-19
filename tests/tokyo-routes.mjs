import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

await playtest('routes-check',async({page,boot,screen,press,snap})=>{
  let downloads=[]
  page.on('response',r=>{
    const path=new URL(r.url()).pathname
    const bytes=Number(r.headers()['content-length'])
    if(bytes)downloads.push({path,bytes})
  })
  const report=route=>{
    const sum=downloads.reduce((n,x)=>n+x.bytes,0)
    console.log(route,downloads.length,'requests,',sum,'bytes')
    assert.ok(downloads.some(d=>d.path.endsWith('/Player.wasm')))
    const texture=name=>downloads.some(d=>d.path.includes('/'+name+'-')&&!d.path.includes('-card-')&&d.path.endsWith('.webp'))
    assert.ok(texture(route),route+' sky')
    assert.equal(texture('signs'),route!=='pass')
    assert.equal(texture('relief'),route!=='night')
    const mountain=downloads.filter(d=>/\/(caldera|grove|exposure|woodland|wild|canopy|props|workshop|buildings|ground|prefecture)-/.test(d.path))
    if(route==='pass')assert.ok(mountain.length>=6)
    else assert.deepEqual(mountain,[])
    downloads=[]
  }
  await boot()
  await snap('home')
  report('pass')
  await press('sound')
  await press('routes')
  await press('guide-events')
  await snap('events')
  for(const route of ['night','bay']){
    await press('map-'+route)
    await screen('menu')
    downloads=[]
    await boot()
    await snap(route+'-home')
    report(route)
    await press('play')
    await screen('drive')
    await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
    assert.equal(await page.locator('#speed').textContent(),'0')
    await snap(route+'-start')
    await page.keyboard.down('KeyW')
    await page.waitForFunction(()=>window.__touge?.snapshot?.distance>185,undefined,{timeout:33000})
    await page.keyboard.up('KeyW')
    await snap(route+'-road')
    await press('pause')
    // Sample the renderer at the finish without changing the race or the save.
    const end=await page.evaluate(()=>{
      const {sides,course}=window.__touge.world
      sides.update(course.extent,false)
      const spans=[...sides.sections.keys()]
      return {last:Math.max(...spans)*100,finish:course.extent,end:course.pavementEnd}
    })
    assert.ok(end.last>=end.finish&&end.last<end.end&&end.last+100>=end.end)
    await press('home')
    await screen('menu')
    await press('routes')
  }
  await press('guide-tour')
  await press('waypoint')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
  assert.equal(await page.locator('#speed').textContent(),'0')
  assert.equal(await page.locator('#time').count(),0)
  assert.ok(await page.evaluate(()=>window.__touge.world.course.id==='pass'))
  await snap('homecoming')
})

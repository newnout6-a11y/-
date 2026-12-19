import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

await playtest('startup-check',async({page,screen,url,snap})=>{
  await page.addInitScript(()=>{
    localStorage.setItem('tokyo.lang','en')
    window.stages=[]
    const observe=new MutationObserver(()=>{
      const meter=document.querySelector('#arrival progress')
      if(meter?.hasAttribute('value'))window.stages.push([meter.value,meter.max])
    })
    observe.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['value']})
  })
  let release
  const pending=new Promise(resolve=>{release=resolve})
  await page.route('**/caldera-*.data',async route=>{
    await pending
    await route.continue()
  })
  await page.goto(url,{waitUntil:'domcontentloaded'})
  try{
    const splash=page.locator('#arrival')
    await page.waitForFunction(()=>window.stages.some(([count])=>count>5))
    assert.equal(await splash.locator('span').innerText(),'Loading')
    assert.equal(await splash.locator('.mark').count(),1)
    assert.ok(await splash.locator('img').evaluate(el=>el.complete&&el.naturalWidth>=1366))
    assert.equal(await page.locator('body').getAttribute('data-view'),'loading')
    assert.ok(await splash.evaluate(el=>el.scrollWidth===el.clientWidth))
    await snap('preparing')
  }finally{release()}
  await screen('menu')
  await page.waitForSelector('#arrival',{state:'detached'})
  const steps=await page.evaluate(()=>window.stages)
  const total=steps[0][1]
  assert.ok(steps.every(([count,max],i)=>max===total&&count>=(steps[i-1]?.[0]??0)&&count<=total))
  assert.deepEqual(steps.at(-1),[total,total])
  assert.equal(await page.locator('html').getAttribute('lang'),'en')
  console.log('Cold start, blocked terrain, progress, first frame and saved language passed',total)
},{width:390,height:844,touch:true})

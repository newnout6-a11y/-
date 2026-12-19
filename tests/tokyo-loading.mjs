import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

async function startup({page,screen,url,snap}){
  const {width,height}=page.viewportSize()
  const portrait=height>=width
  const covers=[]
  const physics=[]
  page.on('request',request=>{
    if(/\/hakone-(tall-)?[\w-]+\.webp$/.test(request.url()))covers.push(request.url())
    if(/\/rapier-[\w-]+\.wasm$/.test(request.url()))physics.push(request.url())
  })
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
    const image=await splash.locator('img').evaluate(async el=>{
      await el.decode()
      return [el.naturalWidth,el.naturalHeight,el.currentSrc]
    })
    assert.deepEqual(image.slice(0,2),portrait?[1080,1920]:[1920,1080])
    assert.deepEqual(covers,[image[2]],'load only the cover for this viewport')
    assert.equal(await page.locator('body').getAttribute('data-view'),'loading')
    assert.ok(await splash.evaluate(el=>el.scrollWidth===el.clientWidth))
    await snap(portrait?'preparing':'landscape')
  }finally{release()}
  await screen('menu')
  const module=await page.locator('link[rel="preload"][href*="/rapier-"]').evaluate(el=>el.href)
  assert.deepEqual(physics,[module],'wasm-bindgen reuses the early fetch')
  await page.waitForSelector('#arrival',{state:'detached'})
  const steps=await page.evaluate(()=>window.stages)
  const total=steps[0][1]
  assert.ok(steps.every(([count,max],i)=>max===total&&count>=(steps[i-1]?.[0]??0)&&count<=total))
  assert.deepEqual(steps.at(-1),[total,total])
  assert.equal(await page.locator('html').getAttribute('lang'),'en')
  console.log('Cold start, blocked terrain, progress, first frame and saved language passed',total)
}

await playtest('startup-check',startup,{width:390,height:844,touch:true})
await playtest('startup-check',startup)

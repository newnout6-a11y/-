import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
import {withGame,watch} from './support/game.mjs'

const folder=resolve(process.env.LIVEN_DIST||'dist')
const out=process.env.LIVEN_OUT||'output/v2/boot'
await mkdir(out,{recursive:true})
const hash=data=>createHash('sha256').update(data).digest('hex')
const label=process.env.LIVEN_DIST?'archive':'local'

await withGame(async(browser,base)=>{
  const errors=[],requests=[],bad=[]
  const origin=new URL(base).origin
  const page=await browser.newPage({viewport:{width:1440,height:810}})
  watch(page,errors)
  // Block all external loads. The game must boot with only the packaged server.
  await page.route('**/*',route=>{
    const path=new URL(route.request().url())
    if (path.origin===origin||['blob:','data:'].includes(path.protocol))return route.continue()
    bad.push(path.href)
    return route.abort()
  })
  page.on('response',r=>{
    const path=new URL(r.url())
    if(path.origin!==origin)return
    requests.push(path.pathname)
    if(!r.ok())bad.push([path.href,r.status()])
  })
  const response=await page.goto(base)
  assert.equal(response.status(),200)
  const sha256=hash(await response.body())
  assert.equal(sha256,hash(await readFile(resolve(folder,'index.html'))))
  await page.locator('body[data-view="menu"]').waitFor()
  await page.locator('#boot').waitFor({state:'hidden'})
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.locator('#telemetry').count(),0)
  await page.screenshot({path:out+'/'+label+'-menu.png'})
  await page.keyboard.press('Enter')
  await page.locator('body[data-view="countdown"]').waitFor()
  await page.keyboard.down('ArrowUp')
  await page.locator('body[data-view="racing"]').waitFor()
  await page.waitForFunction(()=>Number(document.querySelector('#speed').textContent)>42,null,{timeout:12000})
  const speed=Number(await page.locator('#speed').textContent())
  await page.keyboard.up('ArrowUp')
  await page.keyboard.press('Escape')
  await page.locator('body[data-view="paused"]').waitFor()
  await page.locator('[data-act="resume"]').click()
  await page.locator('body[data-view="racing"]').waitFor()
  await page.screenshot({path:out+'/'+label+'-game.png'})
  await page.keyboard.press('Escape')
  await page.locator('#pauseScreen .to-garage').click()
  await page.locator('#bayLoading').waitFor({state:'hidden'})
  await page.locator('#enterCabin').click()
  await page.locator('#leaveCabin').waitFor()
  for(const [path,control] of [['events/','#go'],['profile/','#history'],['online/','#create'],['race/','#noSession']]){
    const doc=await page.goto(base+path)
    assert.equal(hash(await doc.body()),hash(await readFile(resolve(folder,path,'index.html'))))
    await page.locator(control).waitFor()
  }
  const assets=[...new Set(requests.filter(path=>path.startsWith('/assets/')))]
  assert.ok(assets.length>6)
  for(const path of assets){
    const asset=await fetch(new URL(path,base))
    assert.equal(hash(new Uint8Array(await asset.arrayBuffer())),hash(await readFile(resolve(folder,'.'+path))),path)
  }
  assert.deepEqual(bad,[])
  assert.deepEqual(errors,[])
  const result={sha256,version:browser.version(),speed,requests,assets,bad,errors}
  await writeFile(out+'/'+label+'.json',JSON.stringify(result,null,2))
  console.log('PASS',label,sha256,'km/h',speed,'verified assets',assets.length,'external requests',bad.length)
})

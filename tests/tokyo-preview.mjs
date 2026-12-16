import {once} from 'node:events'
import {mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {chromium} from 'playwright'
import {preview} from '../tools/tokyo/serve.mjs'

/** Give each test the actual built files and an isolated local listener.
 * Never reuse a developer's older server or a browser's saved profile. */
export async function playtest(name,run,{width=1366,height=768,touch=false}={}){
  const folder=resolve('output/reboot/temp',name)
  await mkdir(folder,{recursive:true})
  const server=preview()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/'
  const errors=[]
  let browser,page
  try{
    browser=await chromium.launch({channel:process.env.TOUGE_BROWSER||'chrome',
      args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']})
    page=await browser.newPage({viewport:{width,height},hasTouch:touch})
    page.setDefaultTimeout(19000)
    page.on('pageerror',e=>errors.push(e.stack))
    page.on('console',m=>{
      if(m.type()==='error'||/Exception:|Shader error:|BuildFailed/.test(m.text()))errors.push(m.text().slice(0,400))
    })
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
    const screen=key=>page.waitForSelector('body[data-view="'+key+'"]',{timeout:50000})
    const press=key=>page.locator('[data-act="'+key+'"]').first().click()
    const boot=async()=>{
      const t=performance.now()
      await page.goto(url)
      await screen('menu')
      await page.evaluate(()=>document.fonts.ready)
      console.log('Menu',Math.round(performance.now()-t),'ms')
    }
    const snap=async key=>{
      await page.waitForTimeout(330)
      await page.screenshot({path:resolve(folder,key+'.jpg'),quality:95})
    }
    await run({page,screen,press,boot,snap,url,folder})
    if(errors.length)throw new Error('Runtime errors in '+name)
  }catch(error){
    console.error(errors.slice(0,8))
    await page?.screenshot({path:resolve(folder,'failure.png')}).catch(()=>{})
    throw error
  }finally{
    await browser?.close()
    server.close()
    server.closeAllConnections()
  }
}

import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer } from 'node:net'
import { chromium } from 'playwright'
export const browserOptions={channel:process.env.LIVEN_BROWSER||'chrome',args:['--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows']}
export async function availablePort(){
 const s=createServer()
 s.listen(0,'127.0.0.1')
 await once(s,'listening')
 const port=s.address().port
 await new Promise(ok=>s.close(ok))
 return port
}
export async function game(){
 let closed=false
 const url=process.env.LIVEN_URL
 if(url)return {url:new URL('/',url).href,close:async()=>{}}
 const root=resolve(process.env.LIVEN_DIST||'dist')
 const file=resolve(root,'server/main.mjs')
 await readFile(file)
 const port=await availablePort()
 const child=spawn(process.execPath,[file],{windowsHide:true,env:{...process.env,LIVEN_PORT:String(port),LIVEN_HOST:'127.0.0.1',LIVEN_ROOT:root},stdio:['ignore','pipe','pipe']})
 const close=async()=>{
   if(closed||child.exitCode!==null||child.signalCode!==null)return
   closed=true
   const exit=once(child,'exit')
   child.kill()
   await exit
 }
 child.stderr.on('data',d=>console.error(String(d).slice(-1000)))
 process.once('exit',()=>{if(!closed)child.kill()})
 try{
   await new Promise((ok,no)=>{
     const t=setTimeout(()=>no(Error('Server failed to start')),12000)
     child.once('error',err=>{clearTimeout(t);no(err)})
     child.once('exit',c=>{clearTimeout(t);no(Error('Server exit '+c))})
     child.stdout.on('data',data=>{if(String(data).includes('http://')){clearTimeout(t);ok()}})
   })
   return {url:'http://127.0.0.1:'+port+'/',close}
 }catch(e){await close();throw e}
}
export async function launchGame(){
 const service=await game()
 let browser
 try{
   browser=await chromium.launch(browserOptions)
   return {browser,url:new URL(service.url),close:async()=>{
     try {await browser.close()}finally{await service.close()}
   }}
 }catch(e){await service.close();throw e}
}
export async function withGame(fn){
 const app=await launchGame()
 try{await fn(app.browser,app.url.href)}finally{await app.close()}
}
export const read=async p=>p.evaluate(()=>{
 const text=document.getElementById('telemetry')?.textContent
 return text?JSON.parse(text):null
})
export const waitValue=async(p,key,expected,timeout=12000)=>p.waitForFunction(([key,expected])=>{
 const text=document.getElementById('telemetry')?.textContent
 return text&&JSON.parse(text)[key]===expected
},[key,expected],{timeout})
export function watch(p,errors){
 p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
 p.on('console',m=>{
   if(m.type()==='error'&&!m.text().startsWith('WebSocket connection to')){
     console.error(m.text().slice(0,510))
     errors.push(m.text().slice(0,510))
   }
 })
}

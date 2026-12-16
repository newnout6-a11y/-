import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
import {launch} from '../tools/tokyo/serve.mjs'

async function build(t,body){
  const temp=resolve('output/reboot/temp')
  await mkdir(temp,{recursive:true})
  const root=await mkdtemp(resolve(temp,'launcher-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  await writeFile(resolve(root,'index.html'),body)
  return root
}
const listen=async(t,root,port=0)=>{
  const result=await launch(root,port)
  if(result.server)t.after(()=>{result.server.close();result.server.closeAllConnections()})
  return result
}

test('two clicks open one game and keep the garage on the same browser origin',async t=>{
  const root=await build(t,'<title>TOUGE</title>Перевал')
  const first=await listen(t,root)
  const port=first.server.address().port
  const again=await listen(t,root,port)
  assert.equal(again.server,null)
  assert.equal(again.url,first.url)
  const result=await promisify(execFile)(process.execPath,['tools/tokyo/serve.mjs'],{
    env:{...process.env,TOKYO_DIR:root,TOKYO_PORT:String(port)},timeout:5000,windowsHide:true})
  assert.equal(result.stderr,'')
  assert.ok(result.stdout.includes(first.url))
  assert.equal(await (await fetch(first.url)).text(),'<title>TOUGE</title>Перевал')
})

test('another build with the same index length remains untouched',async t=>{
  const one=await build(t,'old')
  const two=await build(t,'new')
  const old=await listen(t,one)
  const fresh=await listen(t,two,old.server.address().port)
  assert.notEqual(fresh.url,old.url)
  assert.equal(await (await fetch(old.url)).text(),'old')
  assert.equal(await (await fetch(fresh.url)).text(),'new')
})

test('a busy port serving other content uses a free loopback port',async t=>{
  const root=await build(t,'TOUGE')
  const occupied=createServer((req,res)=>res.writeHead(404).end())
  t.after(()=>occupied.close())
  occupied.listen(0,'127.0.0.1')
  await once(occupied,'listening')
  const fresh=await listen(t,root,occupied.address().port)
  assert.equal(fresh.server.address().address,'127.0.0.1')
  assert.equal(await (await fetch(fresh.url)).text(),'TOUGE')
  await assert.rejects(launch(root,-1),/Invalid TOKYO_PORT/)
})

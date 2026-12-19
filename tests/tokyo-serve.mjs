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

test('preview compresses JS and WebAssembly on demand and revalidates a rebuilt player',async t=>{
  const root=await build(t,'TOUGE')
  await mkdir(resolve(root,'assets'))
  const first='abcde'.repeat(40000)
  const file=resolve(root,'assets/Player.wasm')
  await writeFile(file,first)
  const {url}=await listen(t,root)
  const target=url+'assets/Player.wasm'
  const read=(headers={})=>fetch(target,{headers:{'Accept-Encoding':'gzip',...headers}})
  const response=await read()
  assert.equal(response.headers.get('content-encoding'),'gzip')
  assert.equal(response.headers.get('content-type'),'application/wasm')
  assert.ok(Number(response.headers.get('content-length'))<4096)
  assert.equal(await response.text(),first)
  const tag=response.headers.get('etag')
  assert.equal((await read({'If-None-Match':tag})).status,304)
  const plain=await read({'Accept-Encoding':'br, gzip;q=0','If-None-Match':tag})
  assert.equal(plain.headers.get('content-encoding'),null)
  assert.equal(await plain.text(),first)
  await writeFile(file,first+'v2')
  assert.equal(await (await read({'If-None-Match':tag})).text(),first+'v2')
  const js='const drive=1\n'.repeat(2000)
  await writeFile(resolve(root,'assets/drive.js'),js)
  const script=await fetch(url+'assets/drive.js')
  assert.equal(script.headers.get('content-encoding'),'gzip')
  assert.equal(await script.text(),js)
  await writeFile(resolve(root,'assets/Player.data'),first)
  const payload=await fetch(url+'assets/Player.data')
  assert.equal(payload.headers.get('content-encoding'),'gzip')
  assert.equal(await payload.text(),first)
  await writeFile(resolve(root,'assets/sky-aB7fN-m2.webp'),first)
  const image=await fetch(url+'assets/sky-aB7fN-m2.webp')
  assert.equal(image.headers.get('content-encoding'),null)
  assert.match(image.headers.get('cache-control'),/immutable/)
  assert.equal(await image.text(),first)
})

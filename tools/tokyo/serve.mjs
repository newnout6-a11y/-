/** Loopback-only preview for an unpacked game archive. No dependencies. */
import { createServer,get } from 'node:http'
import { statSync,createReadStream,readFileSync } from 'node:fs'
import { resolve,extname } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'

const compress=promisify(gzip)
const acceptsGzip=req=>req.headers['accept-encoding']?.split(',').some(item=>{
  const [codec,q]=item.trim().toLowerCase().split(/\s*;\s*q\s*=\s*/)
  return codec==='gzip'&&(q===undefined||Number(q)>0)
})

const base=fileURLToPath(new URL('.',import.meta.url))
const output=resolve(process.env.TOKYO_DIR||resolve(base,'../../output/reboot/yandex'))
const port=Number(process.env.TOKYO_PORT??5317)
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.txt':'text/plain; charset=utf-8','.glb':'model/gltf-binary',
  '.wasm':'application/wasm','.bin':'application/octet-stream','.data':'application/octet-stream','.mp3':'audio/mpeg','.ogg':'audio/ogg','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml'}
export function preview(root=output){
  if(!statSync(resolve(root,'index.html'),{throwIfNoEntry:false})?.isFile()){
    throw new Error('Run npm run build:tokyo first.')
  }
  // Keep compression local to this preview. The upload archive still works
  // on plain static hosts and on hosts applying their own content encoding.
  const packed=new Map()
  return createServer(async(req,res)=>{
    const reqPath=req.url.split('?')[0]
    const file=reqPath==='/'?'index.html':reqPath.slice(1)
    const type=types[extname(file)]
    if(!['GET','HEAD'].includes(req.method)||!type||!/^(?:index\.html|credits\.txt|assets\/(?:[a-zA-Z0-9_-]+\.[a-z0-9]+|Player\.(?:framework|loader)\.js))$/.test(file)){
      res.writeHead(404).end()
      return
    }
    const path=resolve(root,file)
    const info=statSync(path,{throwIfNoEntry:false})
    if(!info?.isFile()){res.writeHead(404).end();return}
    const zip=info.size>8192&&(/\.(js|wasm|css)$/.test(file)||file==='assets/Player.data')&&acceptsGzip(req)
    const tag='"'+info.size+'-'+info.mtimeMs+(zip?'-gz':'')+'"'
    const hashed=/-[\w-]{8}\.[a-z0-9]+$/.test(file)
    const headers={'Content-Type':type,'Cache-Control':hashed?'max-age=31536000, immutable':'no-cache',
      'Vary':'Accept-Encoding','ETag':tag}
    const current=req.headers['if-none-match']===tag
    if(zip){
      const key=file+tag
      try{
        if(!packed.has(key)){
          if(packed.size>=16)packed.delete(packed.keys().next().value)
          packed.set(key,readFile(path).then(bytes=>compress(bytes,{level:4})))
        }
        const bytes=await packed.get(key)
        res.writeHead(current?304:200,{...headers,'Content-Encoding':'gzip','Content-Length':bytes.length})
        res.end(current||req.method==='HEAD'?undefined:bytes)
      }catch{
        packed.delete(key)
        res.writeHead(500).end()
      }
      return
    }
    res.writeHead(current?304:200,{...headers,'Content-Length':info.size})
    if(current||req.method==='HEAD'){res.end();return}
    createReadStream(path).on('error',()=>res.destroy()).pipe(res)
  })
}
const host='127.0.0.1'
const address=n=>'http://'+host+':'+n+'/'

// Only reuse the same build. Its index references the hashed game bundle.
// Keep the original origin (and the player's garage) across double clicks.
function sameGame(root,n){
  const index=readFileSync(resolve(root,'index.html'))
  return new Promise(done=>{
    const req=get(address(n),{agent:false,signal:AbortSignal.timeout(1300)},res=>{
      if(res.statusCode!==200||!res.headers['content-type']?.startsWith('text/html')||
         Number(res.headers['content-length'])!==index.length){
        res.destroy()
        done(false)
        return
      }
      const chunks=[]
      res.on('data',chunk=>chunks.push(chunk))
      res.once('end',()=>done(Buffer.concat(chunks).equals(index)))
      res.once('error',()=>done(false))
      res.once('close',()=>done(false))
    })
    req.once('error',()=>done(false))
  })
}

export async function launch(root=output,preferred=port){
  if(!Number.isInteger(preferred)||preferred<0||preferred>65535)throw new RangeError('Invalid TOKYO_PORT')
  const srv=preview(root)
  const listen=n=>new Promise((ok,fail)=>{
    const onError=e=>{srv.off('listening',onReady);fail(e)}
    const onReady=()=>{srv.off('error',onError);ok()}
    srv.once('error',onError)
    srv.once('listening',onReady)
    srv.listen(n,host)
  })
  try{
    await listen(preferred)
  }catch(e){
    if(!preferred||e.code!=='EADDRINUSE')throw e
    if(await sameGame(root,preferred))return {url:address(preferred),server:null}
    await listen(0)
  }
  return {url:address(srv.address().port),server:srv}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const {url}=await launch()
    console.log('TOUGE  '+url)
    if(process.argv.includes('--open')){
      const [cmd,args]=process.platform==='win32'?['rundll32.exe',['url.dll,FileProtocolHandler',url]]:
        process.platform==='darwin'?['open',[url]]:['xdg-open',[url]]
      spawn(cmd,args,{stdio:'ignore',windowsHide:true}).on('error',()=>console.log('Open '+url+' in your browser.')).unref()
    }
  }catch(error){
    console.error('TOUGE launch failed.',error.message)
    process.exitCode=1
  }
}

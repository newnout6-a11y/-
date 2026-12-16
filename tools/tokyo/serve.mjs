/** Loopback-only preview for an unpacked game archive. No dependencies. */
import { createServer,get } from 'node:http'
import { statSync,createReadStream,readFileSync } from 'node:fs'
import { resolve,extname } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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
  return createServer((req,res)=>{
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
    res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,'Cache-Control':'no-cache'})
    if(req.method==='HEAD'){res.end();return}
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

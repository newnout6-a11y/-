import type {Plugin} from 'vite'

// Rapier compat ships its WebAssembly as a 4 MB JS literal. wasm-bindgen
// also takes a URL, in which case it can compile the module while fetching.
// Leave Node, dev, and any unrecognised future wrapper untouched.
const wrapper=/module_or_path:[$\w]+\.toByteArray\("(AGFzbQ[\w+/=]+)"\)\.buffer/
export function splitPhysics(source:string,asset:(bytes:Buffer)=>string){
  const found=wrapper.exec(source)
  if(!found)return
  const bytes=Buffer.from(found[1],'base64')
  if(bytes.length<8||bytes.readUInt32LE(4)!==1)return
  return source.slice(0,found.index)+'module_or_path:'+asset(bytes)+source.slice(found.index+found[0].length)
}

export const physics:Plugin={
  name:'touge-physics',
  apply:'build',
  enforce:'pre',
  transform(source,id){
    if(!id.replaceAll('\\','/').endsWith('/@dimforge/rapier3d-compat/dist/rapier.mjs'))return
    const code=splitPhysics(source,bytes=>{
      const ref=this.emitFile({type:'asset',name:'rapier.wasm',source:bytes})
      return 'import.meta.ROLLUP_FILE_URL_'+ref
    })
    if(code)return {code,map:null}
  },
  transformIndexHtml(html,ctx){
    const file=Object.keys(ctx.bundle??{}).find(path=>/^assets\/rapier-[\w-]+\.wasm$/.test(path))
    if(!file)return html
    return [{tag:'link',attrs:{rel:'preload',as:'fetch',href:'./'+file,crossorigin:'anonymous'},injectTo:'head'}]
  }
}

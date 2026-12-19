/** Make a multi-resolution mesh library of the actual roadside scans.
 * Geometry is local +Y-up, textured into wild.py's sheet.
 */
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const pipeline=createRequire(resolve('output/reboot/tools/pipeline/package.json'))
const use=name=>import(pathToFileURL(pipeline.resolve(name)))
const {NodeIO}=await use('@gltf-transform/core')
const {MeshoptSimplifier:opt}=await use('meshoptimizer')
await opt.ready
const io=new NodeIO()
const chunks=[]
function header(...n){return Buffer.from(Uint32Array.from(n).buffer)}
const tasks=[
  ['rock_moss_set_01',[0,1,2,3,4,5],[0,0,1024,1024],[480,112]],
  ['rock_face_01',[0],[1024,0,1024,1024],[1570,385]],
  ['fern_02',[0,1,2],[0,1024,512,512],[353,75]],
  ['grass_medium_01',[0,6,8],[512,1024,512,512],[165,46]],
  ['grass_medium_02',[1,3],[0,1536,512,512],[190,46]],
  ['shrub_04',[0],[512,1536,512,512],[870,146]],
]
let models=0
for(const [key,ids,box,budgets] of tasks){
  const doc=await io.read(resolve('output/reboot/temp/nature/'+key+'/'+key+'.gltf'))
  const rock=key.startsWith('rock')
  for(const n of ids) {
    const mesh=doc.getRoot().listMeshes()[n]
    const prim=mesh.listPrimitives()[0]
    const [p,v,uv]=['POSITION','NORMAL','TEXCOORD_0'].map(a=>prim.getAttribute(a).getArray())
    const attrs=new Float32Array(p.length/3*5)
    const bounds=[Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity]
    for(let i=0;i<p.length/3;i++){
      attrs.set(v.subarray(i*3,i*3+3),i*5)
      attrs.set(uv.subarray(i*2,i*2+2),i*5+3)
      for(let j=0;j<3;j++){
        bounds[2*j]=Math.min(bounds[2*j],p[3*i+j])
        bounds[2*j+1]=Math.max(bounds[2*j+1],p[3*i+j])
      }
    }
    const orig=Uint32Array.from(prim.getIndices().getArray())
    const counts=[]
    for(const budget of budgets){
      const [idx]=opt.simplifyWithAttributes(orig,p,3,attrs,5,
        rock?[.032,.032,.032,.137,.137]:[.004,.004,.004,.05,.05],null,Math.min(orig.length,budget*3),1.,['Permissive','Prune'])
      if(!idx.length)throw new Error('empty model '+key)
      const [remap,size]=opt.compactMesh(idx)
      const verts=new Float32Array(size*9)
      const [x,y,w,h]=box
      for(let i=0;i<remap.length;i++){
        const j=remap[i]
        if(j>=size)continue
        const k=j*9
        verts.set(p.subarray(i*3,i*3+3),k)
        verts.set(v.subarray(i*3,i*3+3),k+3)
        verts[k+6]=(x+4+uv[2*i]*(w-8))/2048
        verts[k+7]=(y+4+uv[2*i+1]*(h-8))/2048
        const elevation=Math.min(1,Math.max(0,(p[3*i+1]-bounds[2])/(bounds[3]-bounds[2])))
        verts[k+8]=rock?.63+.42*elevation:.41+.67*Math.sqrt(elevation)
      }
      counts.push(idx.length/3)
      chunks.push(header(size,idx.length),Buffer.from(verts.buffer),Buffer.from(Uint16Array.from(idx).buffer))
      if(idx.length%2)chunks.push(Buffer.alloc(2))
      models++
    }
    console.log(key,n,bounds.map(a=>+a.toFixed(2)).join(' '),counts)
  }
}
writeFileSync('src/tokyo/media/world/wild.bin',gzipSync(Buffer.concat([header(0x31304457,models),...chunks]),{level:9}))

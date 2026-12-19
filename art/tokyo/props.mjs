/** Convert the scene transforms and maps from the CC0 source models once.
 * Coordinates stay in metres. Each small object costs no extra draw calls.
 */
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { existsSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { Matrix4,Matrix3,Vector3 } from 'three'
const pipeline=createRequire(resolve('output/reboot/tools/pipeline/package.json'))
const use=name=>import(pathToFileURL(pipeline.resolve(name)))
const {NodeIO}=await use('@gltf-transform/core')
const {MeshoptSimplifier:opt}=await use('meshoptimizer')
const sharp=pipeline('sharp')
await opt.ready
const io=new NodeIO()
const tasks={
  tyre:['old_tyre',900],cart:['tool_cart',2150],chest:['metal_tool_chest',1720],
  lamp:['hanging_industrial_lamp',1170],case:['metal_toolbox',1340],vice:['bench_vice_01',945],
  red:['korean_fire_extinguisher_01',864],welder:['portable_welding_cart',2470],can:['metal_jerrycan',640],
  stool:['metal_stool_02',796],trolley:['industrial_storage_cart',1280],picnic:['wooden_picnic_table',1310],
  cafe:['outdoor_table_chair_set_01',1860],trail:['planter_box_01',610],bench:['painted_wooden_bench',570],
  inn:['wooden_lantern_01',1214],rack:['worn_metal_rack',1556],round:['round_wooden_table_02',847],
  drum:['barrel_03',520],tube:['mounted_fluorescent_lights',722,/_a$/],
  glass:['binoculars',1012],crate:['wooden_crate_02',880],seat:['folding_wooden_stool',482],
  spot:['flood_lights',2366,/floor_double_a/],box:['planter_box_02',510],
  sconce:['industrial_wall_lamp',1250],oil:['small_oil_can_01',620],
  ladder:['wooden_ladder',1035],bucket:['wooden_bucket_01',764],spanner:['adjustable_wrench',456]
}
const cell=384,size=3072,margin=5,u=cell-2*margin
const atlas=Buffer.alloc(size*size*3,97)
let index=0
async function texture(material){
  const name=material?.getName()||''
  const color=material?.getBaseColorTexture()?.getImage()
  const occ=material?.getOcclusionTexture()?.getImage()
  const metal=material?.getMetallicRoughnessTexture()?.getImage()
  const normal=material?.getNormalTexture()?.getImage()
  const tile=index++
  const x=tile%8*cell,y=Math.floor(tile/8)*cell
  if(y>=size)throw new Error('prop atlas overflow')
  const image=bytes=>bytes?sharp(bytes).resize(u,u,{fit:'fill'}).removeAlpha().toColourspace('srgb').raw().toBuffer():null
  const [rgb,ao,rough,n]=await Promise.all([color,occ,metal,normal].map(image))
  const tint=material?.getBaseColorFactor()??[.8,.8,.8,1]
  for(let j=0;j<cell;j++)for(let i=0;i<cell;i++){
    const k=3*(Math.min(u-1,Math.max(0,j-margin))*u+Math.min(u-1,Math.max(0,i-margin)))
    const point=3*((y+j)*size+x+i)
    const stain=ao?.57+.43*ao[k]/255:1
    const paint=rough?.93+.18*rough[k+2]/255:1
    const grain=n?1+(n[k+1]-128)*.00193-(n[k]-128)*.0011:1
    for(let c=0;c<3;c++){
      const v=(rgb?rgb[k+c]:255)*Math.sqrt(tint[c])*stain*paint*grain
      atlas[point+c]=Math.min(255,Math.round(v))
    }
  }
  return [x+margin,y+margin,/glass|emissive/i.test(name)]
}
const result={}
const chunks=[]
let total=0
for(const [id,[source,target,filter]] of Object.entries(tasks)){
  const doc=await io.read(resolve('output/reboot/temp/nature/'+source+'/'+source+'.gltf'))
  const root=doc.getRoot()
  const batch=[]
  let count=0
  for(const node of root.listNodes()){
    if(!node.getMesh()||(filter&&!filter.test(node.getName())))continue
    const transform=new Matrix4().fromArray(node.getWorldMatrix())
    const norm=new Matrix3().getNormalMatrix(transform)
    for(const prim of node.getMesh().listPrimitives()){
      const material=prim.getMaterial()
      if(/paper/.test(material?.getName()||''))continue
      const [p,n,uv]=['POSITION','NORMAL','TEXCOORD_0'].map(key=>prim.getAttribute(key)?.getArray())
      const idx=Uint32Array.from(prim.getIndices().getArray())
      batch.push({p,n,uv,idx,transform,norm,material})
      count+=idx.length/3
    }
  }
  const textures=new Map()
  const vert=[],elem=[]
  const min=new Vector3(Infinity,Infinity,Infinity),max=min.clone().multiplyScalar(-1)
  for(const {p,n,uv,idx,transform,norm,material} of batch){
    if(!textures.has(material))textures.set(material,await texture(material))
    const [x,y,light]=textures.get(material)
    const stride=5
    const attrs=new Float32Array(p.length/3*stride)
    for(let i=0;i<p.length/3;i++){
      attrs.set(n.subarray(i*3,i*3+3),i*stride)
      if(uv)attrs.set(uv.subarray(i*2,i*2+2),i*stride+3)
    }
    const limit=Math.min(idx.length,Math.max(36,Math.floor((idx.length/3)*target/count)*3))
    const [indices]=opt.simplifyWithAttributes(idx,p,3,attrs,stride,[.033,.033,.033,.191,.191],null,limit,.076,['Permissive','Prune'])
    const [remap,num]=opt.compactMesh(indices)
    const first=vert.length/9
    const local=new Float32Array(num*9)
    for(let i=0;i<remap.length;i++){
      const k=remap[i]
      if(k>=num)continue
      const a=new Vector3().fromArray(p,i*3).applyMatrix4(transform)
      const b=new Vector3().fromArray(n,i*3).applyNormalMatrix(norm)
      min.min(a);max.max(a)
      const U=uv?Math.min(1,Math.max(0,uv[i*2])):.5,V=uv?Math.min(1,Math.max(0,uv[i*2+1])):.5
      local.set([a.x,a.y,a.z,b.x,b.y,b.z,(x+U*u)/size,(y+V*u)/size,light?150:149],k*9)
    }
    for(const z of local)vert.push(z)
    for(const k of indices)elem.push(first+k)
  }
  if(!vert.length||vert.length/9>=65536)throw new Error(id+' mesh: '+vert.length)
  const delta=max.clone().sub(min)
  const mid=min.clone().add(max).multiplyScalar(.5)
  for(let i=0;i<vert.length;i+=9){
    vert[i]-=mid.x;vert[i+1]-=min.y;vert[i+2]-=mid.z
  }
  const bounds=delta.toArray().map(z=>+z.toFixed(4))
  result[id]={source,bounds}
  console.log(id,vert.length/9,elem.length/3,bounds.join(' '))
  total+=elem.length/3
  chunks.push(Buffer.from(Uint32Array.from([vert.length/9,elem.length]).buffer),Buffer.from(Float32Array.from(vert).buffer),
              Buffer.from(Uint16Array.from(elem).buffer))
  if(elem.length%2)chunks.push(Buffer.alloc(2))
}
const out='src/tokyo/media/world/props'
writeFileSync(out+'.json',JSON.stringify(result,null,2)+'\n')
writeFileSync(out+'.bin',gzipSync(Buffer.concat([Buffer.from('TOG1'),...chunks]),{level:9}))
const map='output/reboot/temp/lighting/workshop.png'
if(index>40)throw new Error('Texture layout overlaps garage lighting')
if(existsSync(map)){
  const pixels=await sharp(map).removeAlpha().raw().toBuffer()
  if(pixels.length!==size*1152*3)throw new Error('Workshop lightmap dimensions')
  pixels.copy(atlas,size*1920*3)
}
const water='output/reboot/temp/lighting/foam.png'
if(existsSync(water)){
  const raw=await sharp(water).removeAlpha().raw().toBuffer()
  if(raw.length!==752*752*3)throw new Error('Fluid atlas dimensions')
  for(let i=0;i<752;i++)raw.copy(atlas,((2296+i)*size+1560)*3,i*752*3,(i+1)*752*3)
}
await sharp(atlas,{raw:{width:size,height:size,channels:3}}).resize(896).jpeg({quality:94}).toFile('output/reboot/temp/props-sheet.jpg')
await sharp(atlas,{raw:{width:size,height:size,channels:3}}).webp({quality:88,effort:5}).toFile(out+'.webp')
console.log('Total',total,'triangles',index,'textures')

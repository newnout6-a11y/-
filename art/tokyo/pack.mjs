/** Compress surface batches as glTF. Run after surfaces.py. Tool deps live outside the game. */
import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const work = resolve(process.env.TOUGE_EXPORT || 'output/reboot/temp/export')
const output = resolve('src/tokyo/media/cars')
const pipeline = createRequire(resolve('output/reboot/tools/pipeline/package.json'))
const use = name => import(pathToFileURL(pipeline.resolve(name)))
const { Document, NodeIO } = await use('@gltf-transform/core')
const { meshopt } = await use('@gltf-transform/functions')
const { ALL_EXTENSIONS } = await use('@gltf-transform/extensions')
const { MeshoptEncoder, MeshoptSimplifier: simplify } = await use('meshoptimizer')
await Promise.all([MeshoptEncoder.ready, simplify.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder})
const source = JSON.parse(readFileSync('art/tokyo/sources.json', 'utf8'))
const budgets = {
  supra: 99000, skyline: 129000, r34: 182000, bmw: 62000, lada: 52000,
  mustang: 120000, italia: 120000,
}
async function pack(id) {
  const input = suffix => readFileSync(resolve(work, id + '.' + suffix))
  const meta = JSON.parse(input('json'))
  const vertex = new Float32Array(Uint8Array.from(input('vertices')).buffer)
  const idx = new Uint32Array(Uint8Array.from(input('indices')).buffer)
  const count = vertex.length / 11
  const grouped = new Map()
  // Never collapse across a lamp, moving hub or material boundary.
  for(let i=0; i<idx.length; i+=3) {
    const key = vertex[idx[i]*11 + 8] * 8 + vertex[idx[i]*11 + 9]
    if(!grouped.has(key)) grouped.set(key, [])
    grouped.get(key).push(idx[i],idx[i+1],idx[i+2])
  }
  const result = []
  let errors = 0
  const attributes = new Float32Array(count*5)
  for(let k=0;k<count;k++) attributes.set(vertex.subarray(k*11+3,k*11+8),k*5)
  for (const [key, ids] of grouped) {
    const kind = Math.floor(key / 8)
    // Give the tread and rim the same angular resolution on every chassis.
    // An imported body may contain anything from 10k to 480k triangles.
    const wheel = key%8!==0 && budgets[id] && id!=='skyline'
    const ratio = wheel ? .48 : (budgets[id] || 10000) / (idx.length/3)
    let indices = Uint32Array.from(ids)
    if(ratio < 1 && ids.length>1500) {
      const weight = kind === 1 ? 1.75 : kind===0||kind===16||kind===9 ? .65 : 1
      const target = Math.floor(ids.length/3*Math.min(1,ratio*weight))*3
      let lock=null
      if(wheel && kind===7){
        // Preserve the raised sidewall bead. Decimating it asymmetrically
        // makes the wheel appear to precess when it rotates.
        lock=new Uint8Array(count)
        let lip=0
        for(const i of ids)lip=Math.max(lip,Math.abs(vertex[i*11]))
        for(const i of ids)if(Math.abs(vertex[i*11])>lip-.0002)lock[i]=1
      }
      const [out, error] = simplify.simplifyWithAttributes(
        indices, vertex, 11, attributes, 5, [.055,.055,.055,.13,.13],lock,target,.011,
        kind===1||kind===2||kind===4?['Sparse','LockBorder']:['Sparse','Permissive','Prune'])
      errors = Math.max(errors, error)
      indices = out
    }
    for(let i=0; i<indices.length; i++)result.push(indices[i])
  }
  const indices = Uint32Array.from(result)
  const [remap,size] = simplify.compactMesh(indices)
  const pos = new Float32Array(size*3),norm = new Float32Array(size*3)
  const uv = new Float32Array(size*2),color = new Uint8Array(size*4)
  for(let i=0;i<count;i++){
    const k=remap[i]
    if(k>=size) continue
    const a=i*11
    pos.set(vertex.subarray(a,a+3),k*3)
    norm.set(vertex.subarray(a+3,a+6),k*3)
    const tex = vertex[a+6]>=0
    if(tex) uv.set(vertex.subarray(a+6,a+8),k*2)
    color.set([vertex[a+8]*8,vertex[a+9]*32,Math.round(vertex[a+10]*255),tex?255:0],k*4)
  }
  const doc = new Document()
  const src = source[id] || source.traffic
  doc.getRoot().getAsset().copyright = src.title+' by '+src.author+' / CC BY 4.0 / adapted. '+src.source
  const buf = doc.createBuffer()
  const attr = (a,type='VEC3') => doc.createAccessor().setType(type).setArray(a).setBuffer(buf)
  const prim = doc.createPrimitive().setAttribute('POSITION',attr(pos)).setAttribute('NORMAL',attr(norm))
    .setAttribute('COLOR_0',attr(color,'VEC4').setNormalized(true)).setIndices(attr(indices,'SCALAR'))
  if(meta.texture)prim.setAttribute('TEXCOORD_0',attr(uv,'VEC2'))
  const mesh = doc.createMesh(id).addPrimitive(prim)
  doc.createScene('Vehicle').addChild(doc.createNode(id).setMesh(mesh).setExtras(meta))
  await doc.transform(meshopt({encoder: MeshoptEncoder,level:'medium',quantizePosition:16,quantizeNormal:12,quantizeTexcoord:14}))
  const file=resolve(output,id+'.glb')
  await io.write(file,doc)
  console.log(id, 'triangles',indices.length/3,'verts',size,'err',errors.toFixed(5),'KiB',Math.ceil(statSync(file).size/1024))
}
for(const id of process.argv.slice(2)) await pack(id)

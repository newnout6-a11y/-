import { TextureLoader, ClampToEdgeWrapping, RepeatWrapping, Texture, Mesh, BufferAttribute, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { highlands } from './terrain'
import {startup} from '../loading'
import type { Vehicle } from '../cars'
import type { Route } from '../course'

const urls = import.meta.glob(['../media/cars/*','../media/world/*.webp','!../media/world/*-card.webp'],
  {eager:true,query:'?url',import:'default'}) as Record<string,string>
const textures = new Map<string, Promise<Texture>>()
const images = new TextureLoader()
export function texture(name:string) {
  if(!textures.has(name)) textures.set(name,startup(images.loadAsync(urls['../media/'+name+'.webp'])).then(t=>{
    t.wrapS=RepeatWrapping
    t.wrapT=/\/(pass|night|bay|canopy|prefecture|grove|wild|exposure|buildings|props)$/.test(name)?ClampToEdgeWrapping:RepeatWrapping
    t.flipY=false
    t.anisotropy=/\/(aggregate|tarmac|ground)$/.test(name)?8:/\/(canopy|pass|night|bay)$/.test(name)?1:3
    return t
  }).catch(e=>{textures.delete(name);throw e}))
  return textures.get(name)!
}
export async function scenery(route:Route) {
  // Unity binds the full material table even when a pass won't sample it.
  // Alias unused maps to the resident road texture to avoid allocating the
  // forest, terrain and workshop on a fresh start in either city.
  const mountain=route==='pass'
  const countryside=(id:string)=>mountain?id:'wear'
  const [land,maps]=await Promise.all([mountain?highlands():undefined,Promise.all(
    [route,'blocks',mountain?'wear':'signs','tarmac','wear','aggregate',countryside('ground'),route==='night'?'wear':'relief',
      ...['canopy','prefecture','grove','exposure','wild','buildings','props'].map(countryside)]
      .map(n=>texture('world/'+n)))])
  const [sky,blocks,signs,tarmac,wear,aggregate,ground,relief,canopy,prefecture,grove,exposure,wild,buildings,props]=maps
  return {land,sky,blocks,signs,tarmac,wear,aggregate,ground,relief,canopy,prefecture,grove,exposure,wild,buildings,props}
}
export type Scenery = Awaited<ReturnType<typeof scenery>>
const gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const vehicles = new Map<Vehicle,ReturnType<typeof load>>()
async function load(id: Vehicle){
  const file='cars/'+id
  const {scene} = await gltf.loadAsync(urls['../media/'+file+'.glb'])
  scene.updateMatrixWorld()
  const body = scene.children[0] as Mesh
  const g=body.geometry
  const albedo = body.userData.texture ? await texture(file) : null
  // Only expand the signed-normalized positions. Normals, AO, wheel and
  // finish tags stay packed on the GPU; glTF's scale is uniform here.
  const a=g.attributes.position
  const p=new Float32Array(a.count*3)
  const v=new Vector3()
  for(let i=0;i<a.count;i++) v.fromBufferAttribute(a,i).applyMatrix4(body.matrixWorld).toArray(p,3*i)
  g.setAttribute('position',new BufferAttribute(p,3))
  g.computeBoundingSphere()
  g.computeBoundingBox()
  if(!Array.isArray(body.material)) body.material.dispose()
  return { g,albedo,hubs:body.userData.hubs as [number,number,number,number] }
}
export function vehicle(id:Vehicle){
  if(!vehicles.has(id)) vehicles.set(id,load(id).catch(e=>{vehicles.delete(id);throw e}))
  return vehicles.get(id)!
}
export type CarAsset=Awaited<ReturnType<typeof load>>

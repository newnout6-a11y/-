import { Vector2, Vector3, Vector4, Matrix4, Texture } from 'three'
import type { Scenery } from './assets'
import {smooth,type Route} from '../course'

export function rgb(c:number,level=1){
  return new Vector3((c>>16)&255,(c>>8)&255,c&255).multiplyScalar(level/255)
}

export function sunPosition(id:Route){
  const [a,h]=(id==='pass'?[28.8,5.1]:id==='night'?[-124,4.31]:[116,51.88]).map(v=>v*Math.PI/180)
  return new Vector3(Math.sin(a)*Math.cos(h),Math.sin(h),Math.cos(a)*Math.cos(h))
}

export function lights(id:Route, assets:Scenery) {
  const pass=id==='pass', city=id==='night'
  return {
    uPhase: {value:city?0:pass?1:2}, uTime:{value:0},uRoadS:{value:0},uSky:{value:assets.sky},
    uBlocks:{value:assets.blocks},uSigns:{value:assets.signs},uAsphalt:{value:assets.tarmac},
    uWear:{value:assets.wear},uAggregate:{value:assets.aggregate},uGround:{value:assets.ground},
    uRelief:{value:assets.relief},uCanopy:{value:assets.canopy},uPanel:{value:assets.prefecture},uGrove:{value:assets.grove},
    uTopo:{value:assets.exposure},uWild:{value:assets.wild},uBuilding:{value:assets.buildings},uProps:{value:assets.props},
    uHaze:{value:pass?new Vector3(.256,.305,.382):city?new Vector3(.096,.128,.191):new Vector3(.365,.503,.654)},
    uSun:{value:sunPosition(id)},uDawn:{value:0},
    uDirect:{value:pass?new Vector3(1.88,1.18,.674):city?new Vector3(.77,.343,.157):new Vector3(1.79,1.614,1.382)},
    uAmbient:{value:pass?new Vector3(.412,.484,.616):city?new Vector3(.168,.236,.386):new Vector3(.396,.511,.627)},
    uHero:{value:new Vector4()}, uLamps:{value:new Vector4(1,0,0,0)},uLaneFrame:{value:new Vector4()},
    uPixels:{value:720},uProbe:{value:null as Texture|null},uProbeWeight:{value:0},uSpeed:{value:0},
    uPreviousProbe:{value:null as Texture|null},uProbeHistory:{value:0},
    uSunMap:{value:null as Texture|null},uCarMap:{value:null as Texture|null},
    uMirror:{value:0},uLake:{value:null as Texture|null},uWaterMatrix:{value:new Matrix4()},
    uSunMatrix:{value:new Matrix4()},uCarMatrix:{value:new Matrix4()},
    uTexel:{value:new Vector2(1/1536,1/1024)},uCasting:{value:0},uQuality:{value:1}
  }
}
export type Light=ReturnType<typeof lights>

// Matched to the two terrain horizons baked in art/tokyo/valley.py.
const morning=new Vector3().setFromSphericalCoords(1,77.4*Math.PI/180,161*Math.PI/180)
const evening=sunPosition('pass')
const am=new Vector3(3.44,2.157,1.118),pm=new Vector3(1.88,1.18,.674)
const amSky=new Vector3(.324,.401,.542),pmSky=new Vector3(.412,.484,.616)
const skylight=new Vector3(.15,.093,.046)
export function passLight(light:Light,dawn:boolean,showroom=0){
  if(light.uPhase.value!==1)return false
  // Let diffuse light take over while the camera faces across the valley.
  // Change shadow maps only once, at the minimum of the directional light.
  const blend=dawn?smooth((.91-showroom)/.55):0
  if(light.uDawn.value===blend)return false
  light.uDawn.value=blend
  const sunrise=blend>=.5
  const changed=(light.uSun.value.z<0)!==sunrise
  if(changed)light.uSun.value.copy(sunrise?morning:evening)
  const direct=smooth(Math.abs(blend*2-1))
  light.uDirect.value.copy(sunrise?am:pm).multiplyScalar(direct)
  light.uAmbient.value.lerpVectors(pmSky,amSky,blend).addScaledVector(skylight,1-direct)
  return changed
}

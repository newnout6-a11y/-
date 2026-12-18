import { Vector2, Vector3, Vector4, Matrix4, Texture } from 'three'
import type { Scenery } from './assets'
import type { Route } from '../course'

export function rgb(c:number,level=1){
  return new Vector3((c>>16)&255,(c>>8)&255,c&255).multiplyScalar(level/255)
}

export function sunPosition(id:Route){
  const [a,h]=(id==='pass'?[28.8,5.1]:id==='night'?[-126,10.02]:[114,47.99]).map(v=>v*Math.PI/180)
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
    uHaze:{value:pass?new Vector3(.256,.305,.382):city?new Vector3(.46,.512,.594):new Vector3(.58,.694,.796)},
    uSun:{value:sunPosition(id)},
    uDirect:{value:pass?new Vector3(1.88,1.18,.674):city?new Vector3(1.56,1.23,.97):new Vector3(1.74,1.62,1.42)},
    uAmbient:{value:pass?new Vector3(.412,.484,.616):city?new Vector3(.466,.548,.68):new Vector3(.51,.607,.735)},
    uHero:{value:new Vector4()}, uLamps:{value:new Vector4(1,0,0,0)},
    uPixels:{value:720},uProbe:{value:null as Texture|null},uProbeWeight:{value:0},uSpeed:{value:0},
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
export function passLight(light:Light,dawn:boolean){
  if(light.uPhase.value!==1||(light.uSun.value.z<0)===dawn)return false
  light.uSun.value.copy(dawn?morning:evening)
  if(dawn){
    light.uDirect.value.set(3.44,2.157,1.118)
    light.uAmbient.value.set(.324,.401,.542)
  }else{
    light.uDirect.value.set(1.88,1.18,.674)
    light.uAmbient.value.set(.412,.484,.616)
  }
  return true
}

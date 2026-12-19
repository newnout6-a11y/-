import {clamp} from '../course'

export type Elevation={x:number;z:number;step:number;size:number;heights:Int16Array}
export function sampleHeight(grid:Elevation,x:number,z:number){
  const n=grid.size,px=clamp((x-grid.x)/grid.step,0,n-1.001),pz=clamp((z-grid.z)/grid.step,0,n-1.001)
  const ix=Math.floor(px),iz=Math.floor(pz),u=px-ix,v=pz-iz
  const a=grid.heights,k=iz*n+ix
  return ((a[k]*(1-u)+a[k+1]*u)*(1-v)+(a[k+n]*(1-u)+a[k+n+1]*u)*v)*.02
}

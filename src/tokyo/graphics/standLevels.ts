/** Overlap the distance bands in city.glsl. Include the whole stand and
 * lateral car motion so a tree fades individually before its mesh leaves.
 * Retain an extra strip on the way out to avoid thrashing at a standstill. */
export function standLevels(distance:number,radius:number,previous:number){
  const near=distance-radius-15,far=distance+radius+15
  let mask=0
  if(near<(previous&1?74:64))mask|=1
  if(far>(previous&2?14:23)&&near<(previous&2?208:196))mask|=2
  if(far>(previous&4?108:119))mask|=4
  return mask
}

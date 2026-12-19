/** A one-way progression for the timed events, a continuous ribbon in free
 * drive. Coordinates are in metres, x east, y forward along the first straight.
 * The route is an original composition of views, not a surveyed public road. */
const knots=[
  [0,0,0],[0,61,0],[11,118,-1],[66,187,-4],[75,253,-6],
  [42,321,-5],[36,385,-3],[124,512,-2],[199,608,-2],[198,702,-5],
  [150,791,-8],[156,861,-10],[206,923,-13],[200,985,-17],
  [144,1023,-21],[55,1052,-25],[32,1095,-27],[65,1138,-30],
  [186,1148,-35],[255,1179,-39],[261,1237,-42],[204,1270,-45],
  [76,1264,-49],[21,1311,-54],[22,1369,-58],[68,1427,-61],
  [178,1485,-64],[248,1557,-68],[309,1698,-72],[388,1751,-74],
  [532,1775,-76],[642,1718,-77],[714,1638,-78],[830,1605,-78],
  [936,1635,-78],[1011,1714,-78],[1115,1745,-78],[1271,1707,-78],
  [1416,1606,-78],[1503,1574,-77],[1638,1584,-76],[1702,1540,-76],
  [1722,1395,-77],[1712,1202,-77],[1755,1117,-76],[1874,1063,-73],
  [1969,955,-66],[1970,877,-63],[1868,805,-57],[1825,739,-54],
  [1859,643,-51],[1963,598,-49],[2146,559,-43],[2204,505,-39],
  [2179,443,-35],[2079,433,-31],[1981,421,-28],[1956,364,-25],
  [2011,306,-21],[2130,281,-16],[2202,219,-13],[2200,140,-8],
  [2148,48,-3],[2052,-13,0],[1874,-35,3],[1735,-7,4],
  [1639,-28,5],[1362,-168,9],[1271,-243,12],[1246,-329,13],
  [1170,-395,15],[1043,-377,18],[962,-308,19],[927,-192,20],
  [873,-147,21],[784,-160,20],[742,-242,19],[739,-336,16],
  [675,-388,13],[573,-377,10],[465,-303,6],[354,-298,4],
  [270,-356,3],[193,-376,3],[85,-352,2],[18,-265,0],[0,-144,0],[0,-65,0],
]
const size=knots.length
const distance=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1])
const vector=(i:number)=>{
  const a=knots[(i-1+size)%size],p=knots[i%size],b=knots[(i+1)%size]
  const l=distance(a,p),r=distance(b,p)
  return p.map((u,j)=>((u-a[j])/l+(b[j]-u)/r)*.5)
}
const samples:number[][]=[]
const lengths:number[]=[]
let perimeter=0
for(let i=0;i<size;i++){
  const a=knots[i],b=knots[(i+1)%size]
  const len=distance(a,b),steps=Math.ceil(len*2)
  const m=vector(i),n=vector(i+1)
  for(let j=0;j<steps;j++){
    const t=j/steps,h=t*t*(3-2*t)
    const p=a.map((v,k)=>v+(b[k]-v)*h+len*t*(1-t)*(m[k]*(1-t)-n[k]*t))
    if(samples.length)perimeter+=distance(p,samples[samples.length-1])
    samples.push(p)
    lengths.push(perimeter)
  }
}
perimeter+=distance(samples[samples.length-1],samples[0])
export const lapLength=Math.round(perimeter/100)*100
// Both events start on the same strip of asphalt as the parked car.
export const gridOffset=1.81
export function lap(s:number){
  const at=s-Math.floor(s/lapLength)*lapLength
  // Reversing over the origin can round a sub-picometre remainder up to
  // a whole lap. The ribbon is indexed on a half-open interval.
  return at>=lapLength||at<0?0:at
}
const meters:number[][]=[]
let cursor=0
for(let i=0;i<lapLength;i++){
  const u=i*perimeter/lapLength
  while(cursor+1<lengths.length&&lengths[cursor+1]<u)cursor++
  const a=samples[cursor],b=samples[(cursor+1)%samples.length]
  const f=(u-lengths[cursor])/((lengths[cursor+1]??perimeter)-lengths[cursor])
  meters.push(a.map((v,j)=>(v+(b[j]-v)*f)*lapLength/perimeter))
}
samples.length=0
lengths.length=0
// The short filter removes curvature steps at the guide points. Renormalise
// arc length so the speedometer and the surface agree around tight hairpins.
for(const radius of [5,6,7]){
  const prev=meters.slice()
  for(let i=0;i<meters.length;i++){
    const p=[0,0,0]
    for(let j=-radius;j<=radius;j++){
      const q=prev[lap(i+j)]
      for(let k=0;k<3;k++)p[k]+=q[k]/(radius*2+1)
    }
    meters[i]=p
  }
}
const arc=[0]
for(let i=0;i<lapLength;i++)arc.push(arc[i]+distance(meters[i],meters[lap(i+1)]))
const path:number[][]=[]
cursor=0
for(let i=0;i<lapLength;i++){
  const target=i*arc[lapLength]/lapLength
  while(arc[cursor+1]<target)cursor++
  const a=meters[cursor],b=meters[lap(cursor+1)]
  const f=(target-arc[cursor])/(arc[cursor+1]-arc[cursor])
  path.push(a.map((v,k)=>(v+(b[k]-v)*f)*lapLength/arc[lapLength]))
}
meters.length=0
export function angle(x:number){return Math.atan2(Math.sin(x),Math.cos(x))}
const tangent=(i:number)=>{
  const a=path[lap(i-1)],b=path[lap(i+1)]
  return Math.atan2(b[0]-a[0],b[1]-a[1])
}
export const ribbon=path.map(([x,y,z],i)=>({
  x,y:z,z:-y,heading:tangent(i),
  pitch:(path[lap(i+1)][2]-path[lap(i-1)][2])*.5,
  bend:angle(tangent(i+1)-tangent(i-1))*.5
}))

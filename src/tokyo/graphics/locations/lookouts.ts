import {random} from '../../course'
import type {Seed,Specimen} from '../grove'
import type {Site} from './site'
import type {Point} from '../batch'
import {tiledRoof} from './tearoom'

const {PI,abs,cos}=Math
const red=0xc04024,black=0x2d302d,bronze=0xba9251,stone=0xdad3c4,wood=0x90613d,rail=0x483e33
const cream=0xf6f2d9
const level=-81.85

export function torii(site:Site,x:number,y:number,z:number,m=1){
  const p=(a:number,b:number,c=0):Point=>[x+m*a,y+m*b,z+m*c]
  const {rod,box,beam,pane}=site
  for(const side of [-1,1]){
    rod(p(2.452*side,-.697),p(2.183*side,5.727),.663*m,red,14,.574*m,18)
    rod(p(2.443*side,-.783),p(2.403*side,.568),.74*m,black,14,.734*m,16)
    rod(p(2.403*side,.534),p(2.4*side,.649),.771*m,0x26332d)
    rod(p(2.191*side,5.291),p(2.176*side,5.377),.753*m,black)
    rod(p(2.197*side,5.371),p(2.177*side,5.511),.82*m,red)
    for(const h of [3.923,4.491])box(...p(2.279*side,h),m*.983,m*.096,m*.309,red)
    for(const u of [-1,1])box(...p(2.243*side,4.21,u*.324),m*.257,m*.407,m*.047,0x952d1f)
    for(const u of [-1,1]){
      rod(p(2.423*side,.16,1.48*u),p(2.373*side,2.33,1.31*u),.317*m,red,14,.279*m,12)
      rod(p(2.423*side,-.86,1.54*u),p(2.404*side,.383,1.45*u),.357*m,black)
      beam(p(2.357*side,1.798,1.556*u),p(2.357*side,1.798),.213*m,red)
      box(...p(2.373*side,2.328,1.309*u),.396*m,.064*m,.396*m,black)
    }
  }
  box(...p(0,4.217),6.782*m,.441*m,.326*m,red)
  box(...p(0,4.92),.615*m,1.153*m,.391*m,red)
  box(...p(0,4.828,.219),.75*m,1.076*m,.099*m,bronze)
  box(...p(0,4.821,.276),.657*m,.978*m,.047*m,0x25332d)
  for(let j=-1;j<=1;j++)box(...p(0,4.816+j*.231,.302),.184*m,.116*m,.027*m,bronze)
  const q=(u:number,h:number,d:number)=>p(4.27*u,h+.381*abs(u)**3.6,d)
  for(let i=-12;i<12;i++){
    const a=i/12,b=(i+1)/12
    for(const side of [-1,1]){
      pane(q(a,5.453,.26*side),q(b,5.453,.26*side),q(b,5.779,.364*side),q(a,5.779,.364*side),14,1,1,red)
      pane(q(a,5.779,.386*side),q(b,5.779,.386*side),q(b,6.07,0),q(a,6.07,0),14,1,1,black)
      beam(q(a,5.818,.367*side),q(b,5.818,.367*side),.118*m,black)
    }
    pane(q(a,5.456,.26),q(a,5.456,-.26),q(b,5.456,-.26),q(b,5.456,.26),14,1,1,red)
  }
  const rope=(i:number)=>p(i*2.086/12,3.72-.474*cos(PI*i/24),.146)
  for(let i=-12;i<12;i++)rod(rope(i),rope(i+1),.052*m,0x977744)
  for(const u of [-9,-3,3,9]){
    const [x0,y0,z0]=rope(u)
    for(let j=0;j<4;j++){
      const offset=(j%2)*.065*m
      box(x0+offset,y0-j*.106*m,z0,.103*m,.115*m,.019*m,cream)
    }
  }
}

function deck({box,rod}:Site,x:number,y:number,z:number,w:number,d:number,depth=7,railing=true){
  const width=Math.ceil(d/.213)
  for(let i=0;i<width;i++){
    const dz=d/width
    box(x,y-.079,z-d*.5+dz*(i+.5),w,.154,dz-.004,i%3===0?0xb99778:0xe0c5a7,112,2.816)
  }
  const n=Math.ceil(w/2.34),m=Math.ceil(d/2.34)
  for(const side of [-1,1]){
    for(let i=0;i<=n;i++){
      const a=x+(i/n-.5)*(w-.129),b=z+side*(d*.5-.068)
      rod([a,y-depth,b],[a,y-.058,b],.269,wood,101)
      if(railing&&side<0)box(a,y+.468,b,.122,1.04,.122,rail)
    }
    for(let i=0;i<=m;i++){
      const a=x+side*(w*.5-.068),b=z+(i/m-.5)*(d-.129)
      if(railing)box(a,y+.429,b,.118,.927,.118,rail)
      if(i%2===0)box(a,y-depth*.5,b,.211,depth,.211,wood,101)
    }
    for(const dy of [.481,.917])if(railing){
      box(x+side*(w*.5-.068),y+dy,z,.072,.099,d,rail)
      if(side<0)box(x,y+dy,z-d*.5+.068,w,.106,.088,rail)
    }
    box(x,y-.209,z+side*(d*.5-.146),w,.212,.218,wood,101)
    box(x+side*(w*.5-.146),y-.22,z,.218,.205,d,wood,101)
  }
}

function binocular({rod,box,prop}:Site,x:number,y:number,z:number){
  rod([x,y,z],[x,y+.16,z],.421,black,14,.327,14)
  rod([x,y+.129,z],[x,y+1.262,z],.15,0x5f7469,14,.126)
  rod([x,y+.912,z],[x,y+.977,z],.226,bronze)
  box(x,y+1.132,z,.29,.211,.227,black)
  for(const d of [-1,1]){
    box(x+d*.197,y+1.246,z,.063,.329,.078,0x59726b)
    rod([x+d*.161,y+1.397,z],[x+d*.234,y+1.397,z],.14,bronze)
  }
  prop('glass',x,y+1.33,z,.08,2.11)
}

function mapBoard({plate,box}:Site,x:number,z:number){
  for(const side of [-1,1])box(x+side*.954,.91,z,.143,2.803,.125,wood,101)
  plate(x,1.49,z+.118,2.353,1.643,141,0,0x403228,.12)
  box(x,2.358,z,2.673,.133,.529,rail,101)
}

export function lakeView(site:Site){
  // The 8.9 m gate stands in the shallows, separate from the wooden deck.
  const water=level-site.origin.y
  torii(site,-12.38,water,-26.91,1.479)
  deck(site,0,0,0,17.98,6.728)
  site.apron(3.294,9,112)
  site.prop('bench',4.197,0,.017,PI-.244,1.47)
  site.prop('bench',-4.612,0,-.39,PI+.176,1.38)
  binocular(site,-2.46,0,-2.719)
  binocular(site,2.19,0,-2.719)
  mapBoard(site,7.054,1.468)
  for(const side of [-1,1])site.prop('trail',side*6.869,0,-2.861,0,1.6)
  const {rod}=site
  for(const side of [-1,1]){
    rod([-12.38+side*2.85,water-3.51,-26.91],[-12.38+side*2.85,water+.024,-26.91],.688,black)
  }
  // Seven diminishing pylons make the narrow shrine approach legible.
  deck(site,-12.38,water+.311,-15.331,2.63,17.032,3.64,false)
  for(let i=0;i<7;i++){
    const z=-7.52-i*2.621
    for(const s of [-1,1])rod([-12.38+s*1.254,water-1.418,z],[-12.38+s*1.254,water+.841,z],.191,rail,102)
  }
}

export function pier(site:Site){
  const {prop,plate,rod,box}=site
  const water=level-site.origin.y
  deck(site,0,0,0,23.47,8.263,6,false)
  site.apron(4.064,11,112)
  // Open-sided ticket pavilion, tiled canopy and service hatch.
  box(-5.41,1.406,0,7.248,2.829,4.947,0xe4d2b8,101,2.85)
  for(const x of [-9.15,-7.41,-5.41,-3.41,-1.66]){
    box(x,1.582,2.69,.131,3.176,.181,rail)
    box(x,1.44,-2.677,.109,2.912,.16,rail)
  }
  for(let i=-1;i<=1;i++){
    const x=-5.41+i*1.97
    box(x,1.633,2.54,1.764,1.224,.064,0x506360,152)
    box(x,1.012,2.69,1.887,.081,.54,0xdcceb5,102)
    box(x,1.654,2.61,.058,1.31,.072,wood)
  }
  tiledRoof(site,-5.41,3.24,0,9.23,6.97,1.741)
  plate(-5.41,2.744,3.897,3.349,1.143,139,0,rail,.114)
  prop('sconce',-9.134,1.792,2.812)
  prop('sconce',-1.661,1.792,2.813)
  site.vending(-10.413,0,2.446)
  prop('bench',-2.572,0,3.164,.123,1.14)
  prop('bench',-8.19,0,3.121,-.13,1.18)
  // Steel ramp down to a floating jetty, with intermediate landings.
  const top=water+.672
  for(let i=0;i<24;i++){
    const z=-4.247-i*.363
    box(1.867,top*(i+1)/24-.079,z,3.163,.167,.395,0xccc8b7,114)
    if(i%4===0)for(const side of [-1,1])rod([1.867+1.435*side,water-2.61,z],[1.867+1.435*side,1.18+top*(i+1)/24,z],.109,black)
  }
  for(const side of [-1,1]){
    const x=1.867+1.435*side
    for(const y of [.523,1.074])rod([x,y,-4.1],[x,y+top,-12.732],.08,rail)
    box(side*11.608,.467,0,.1,.991,8.086,rail,101)
  }
  deck(site,1.867,top,-20.282,3.78,15.51,3.03,false)
  deck(site,1.867,top,-30.158,24.093,4.225,4.161,false)
  for(const x of [-9.666,-4.57,.526,6.641,13.246]){
    rod([x,top-3.75,-31.909],[x,top+.932,-31.909],.309,rail,101)
    rod([x,top+.737,-31.909],[x,top+.914,-31.909],.319,cream)
    prop('tyre',x,top-.57,-32.34,.074,1.173)
  }
  for(const [x,y,z] of [[2.981,top,-14.11],[2.978,top,-15.31],[11.345,top,-29.594],[9.51,0,2.694],[10.402,0,2.618]]){
    prop('crate',x,y,z,.793,.939)
    prop('bucket',x+.118,y+.436,z+.076,.43)
  }
  for(const z of [-2.569,.132,2.645])prop('picnic',6.76,0,z,1.571,.812)
  mapBoard(site,10.079,-1.186)
  for(const x of [8.201,9.891])rod([x,0,-3.96],[x,2.631,-3.96],.085,rail)
  plate(9.047,2.312,-3.89,2.263,.909,138)
}

function stoneLamp({box,rod}:Site,x:number,y:number,z:number,s:number){
  for(let i=0;i<3;i++)box(x,y+s*(i*.093+.043),z,s*(.853-i*.132),s*.103,s*(.853-i*.132),stone,113)
  rod([x,y+.281*s,z],[x,y+1.026*s,z],s*.36,stone,113,s*.254)
  rod([x,y+.962*s,z],[x,y+1.161*s,z],s*.277,stone,113,s*.751)
  box(x,y+1.172*s,z,.749*s,.108*s,.749*s,stone,113)
  box(x,y+1.429*s,z,.412*s,.471*s,.412*s,0xffb859,94)
  for(const side of [-1,1])for(const q of [-1,1])box(x+side*.23*s,y+1.443*s,z+q*.23*s,.082*s,.483*s,.082*s,stone,113)
  rod([x,y+1.631*s,z],[x,y+1.793*s,z],1.132*s,stone,113,.59*s,6)
  rod([x,y+1.672*s,z],[x,y+1.946*s,z],.902*s,stone,113,.123*s,6)
  rod([x,y+1.869*s,z],[x,y+2.117*s,z],.119*s,stone,113,.214*s)
  rod([x,y+2.108*s,z],[x,y+2.211*s,z],.221*s,stone,113,.019*s)
}

export function cedars(site:Site,row:Seed[],plants:Specimen[]){
  const {box,rod,at}=site
  const rand=random(3521)
  box(0,-1.329,-5.281,7.49,2.663,18.732,0xc5c4b8,100)
  site.apron(4.012,4)
  torii(site,0,0,1.199,1.11)
  for(let i=0;i<18;i++){
    const y=i*.127,z=-2.578-i*.728
    box(0,y-.871,z,4.48,1.748,.744,0xada695,113,1.289)
    if(i%4===0)for(const s of [-1,1]){
      box(s*2.733,y-1.327,z,.979,2.655,1.109,0xc1b198,100)
      stoneLamp(site,s*2.713,y,z,.992-i*.013)
    }
  }
  for(const a of [-1,1])for(let j=0;j<18;j++){
    const x=(5.781+rand()*4.81)*a,z=2.613-j*1.334
    const p=at(x,-5.471-rand()*1.42,z)
    row.push({p,species:j%3,h:19+.59*j+8.26*rand(),color:0xd4d7c3,light:.819,sun:1,angle:rand()*PI*2})
    plants.push({p:at(x*.702,-.43+(j<8?0:-2.63),z),id:j%6,angle:rand()*6,
      scale:[3.18,2.62,3.19],shade:.82})
  }
  for(let i=0;i<2;i++)torii(site,0,.074+(.492+i)*1.332,-6.534-i*7.831,.86-i*.27)
  for(const side of [-1,1]){
    rod([side*2.179,.933,-2.27],[side*2.179,3.124,-15.475],.086,black)
    stoneLamp(site,side*3.057,.012,3.268,1.073)
  }
}

export function lookout(site:Site,fuji:boolean){
  const {prop,rod,box}=site
  deck(site,0,0,0,21.86,7.032,7)
  site.apron(3.472,11,112)
  for(const side of [-1,1]){
    prop('bench',side*4.964,0,-.629,PI-.236*side,1.437)
    prop('trail',side*9.92,0,-2.174,.411*side,1.233)
    binocular(site,side*2.116,0,-2.792)
  }
  mapBoard(site,8.766,2.197)
  if(fuji){
    prop('picnic',-8.344,0,.34,.212,.961)
    for(let i=0;i<2;i++){
      rod([-9.96+i*2.427,-.519,2.87],[-9.96+i*2.427,2.779,2.87],.131,rail)
    }
    site.plate(-8.742,2.321,2.912,3.318,1.147,143)
  }else{
    prop('picnic',8.112,0,-.76,.17,1.033)
    prop('picnic',-8.134,0,.614,-.219,1.059)
    for(const x of [-9.606,-6.783]){
      for(const z of [-1.31,2.53])box(x,1.561,z,.166,3.112,.171,wood,101)
    }
    tiledRoof(site,-8.202,3.172,.61,5.444,4.987,1.779)
  }
}

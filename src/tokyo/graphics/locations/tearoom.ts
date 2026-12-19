import type {Point} from '../batch'
import type {Site} from './site'

const {abs,sin,PI}=Math
const beamWood=0xa1744c,timber=0x523b2e,trim=0x362922,slate=0x69706d

/** Swept eaves, hip rafters and round tile caps. Each ring is generated
 * from one continuous profile so that the four corners share their pitch. */
export function tiledRoof(site:Site,x:number,y:number,z:number,w:number,d:number,h:number){
  const {pane,beam,rod,box}=site
  const hip=d*.938,dx=w*.5-hip*.5
  const at=(side:number,t:number,u:number):Point=>{
    const v=side%2
    const dir=side<2?1:-1
    const a=(w-hip*t)*.5,b=d*(1.-t)*.5
    const p=Math.pow(1-t,2.71)
    const liftedEdge=.064*h*p*Math.pow(abs(u),4)
    const height=y+h*(.672*t+.328*t*t)+liftedEdge
    return [x+(v?dir*a:u*a),height,z+(v?u*b:dir*b)]
  }
  for(let k=0;k<4;k++){
    const across=k%2?10:16
    for(let i=0;i<across;i++){
      const u=2*i/across-1,v=u+2/across
      for(let j=0;j<7;j++){
        const t=j/7,r=(j+1)/7
        const uv=(a:number,b:number)=>a*((k%2?d*(1-b):w-hip*b)*.183)
        pane(at(k,t,u),at(k,t,v),at(k,r,v),at(k,r,u),103,1,1,0xc8c9c3,
          [uv(u,t),d*.179*(1-t),uv(v,t),d*.179*(1-t),uv(v,r),d*.179*(1-r),uv(u,r),d*.179*(1-r)])
      }
      const a=at(k,0,u),b=at(k,0,v)
      beam(a,b,.136,0x3c3b36)
      a[1]-=.182;b[1]-=.182
      beam(a,b,.22,timber,101)
      rod([a[0],a[1]-.14,a[2]],[b[0],b[1]-.14,b[2]],.076,slate)
      const p=at(k,.28,u)
      p[1]-=.247
      beam(a,p,.121,0x99683c,102)
    }
    if(k%2===0)for(const dir of [-1,1]){
      const cap=(i:number)=>{
        const p=at(k,i/9,dir)
        p[1]+=.102
        return p
      }
      for(let j=0;j<9;j++)rod(cap(j),cap(j+1),.242,slate,14,.257,9)
      const [a,b,c]=cap(0)
      rod([a,b-.113,c],[a,b+.198,c],.227,slate,14,.207)
    }
  }
  box(x,y+h+.101,z,dx*2+.41,.257,.326,0x3a4140)
  rod([x-dx-.334,y+h+.247,z],[x+dx+.334,y+h+.247,z],.263,slate)
  for(const dir of [-1,1]){
    const p=x+dir*(dx+.19)
    box(p,y+h+.221,z,.172,.362,.49,0x333f43)
    rod([p-dir*.071,y+h+.314,z],[p+dir*.285,y+h+.47,z],.183,slate)
  }
}

function lantern({rod,beam}:Site,x:number,y:number,z:number,r:number,cream=false){
  const h=r*1.566
  const lamp=cream?0xffd398:0xe94326
  rod([x,y+h,z],[x,y+h+.432,z],.019,trim)
  for(const side of [-1,1]){
    rod([x,y+side*h*.896,z],[x,y+side*h*1.071,z],r*1.041,0x2a211a)
    for(let i=0;i<5;i++){
      const t=i/5,v=(i+1)/5
      const size=(q:number)=>r*2*Math.pow(1-.879*q*q,.282)
      rod([x,y+side*h*.913*t,z],[x,y+side*h*.913*v,z],size(t),lamp,94,size(v),16)
      rod([x,y+side*h*.913*t,z],[x,y+side*(h*.913*t+.009),z],size(t)+.009,0x713623,14,size(t)+.006,16)
    }
  }
  beam([x-.162,y+h+.17,z],[x+.162,y+h+.17,z],.021,trim)
}

function shoji({box}:Site,x:number,y:number,z:number,w:number,h:number,slices:number){
  box(x,y,z,w,h,.037,0xe8ca98,152)
  for(let i=0;i<=slices;i++)box(x+w*(i/slices-.5),y,z+.024,i%4?.039:.083,h+.057,.091,timber,101,1.28)
  const rows=Math.ceil(h/.417)
  for(let i=0;i<=rows;i++)box(x,y+h*(i/rows-.5),z+.018,w,i===0||i===rows?.096:.038,.111,timber,101,1.79)
}
export function teaHouse(site:Site){
  const {box,rod,prop,plate,pane}=site
  const z=3.62
  box(0,-1.765,.42,18.37,3.47,10.36,0xb9aa92,100,3.26)
  box(0,-.048,.46,18.68,.092,10.584,0xe4cca8,112,2.118)
  box(0,1.763,.172,15.964,3.53,6.781,0xffecce,104,2.8)
  box(0,3.517,.172,15.831,.891,6.731,0xc6a280,101,1.9)
  box(0,.448,z,16.13,.896,.181,0xb48960,101,1.76)
  for(const y of [.197,.828,2.617,3.182,3.42])box(0,y,z,16.528,.145,.347,timber,102,2.17)
  for(const x of [-8,-5.6,-3.2,-1.25,1.25,3.2,5.6,8]){
    box(x,1.772,z+.15,.175,3.571,.181,timber,101)
    box(x,.189,z+.15,.229,.378,.245,0x746452,113)
    box(x,2.941,4.353,.153,.196,1.792,timber,102)
  }
  for(let i=0;i<2;i++){
    const s=i?1:-1
    shoji(site,s*4.586,1.756,z+.143,6.444,1.561,16)
    box(s*7.989,.523,0,.17,1.037,7.294,0x99633c,101,1.88)
    for(let k=-2;k<=2;k++)box(s*8.041,1.796,k*1.548,.19,3.687,.153,timber,101,1.203)
    for(const k of [-2.62,.482,3.41]){
      box(s*8.467,1.506,k,.203,3.01,.218,trim,101)
      box(s*8.467,.151,k,.352,.317,.337,0x857e6d,100)
    }
  }
  // Slatted doors and four independent indigo noren panels.
  shoji(site,0,1.261,z+.216,2.233,2.461,8)
  box(0,1.264,z+.29,.104,2.429,.075,trim,101)
  for(const x of [-.111,.111])box(x,1.174,3.984,.039,.316,.036,0x28221f)
  rod([-1.414,2.795,4.07],[1.414,2.795,4.07],.058,beamWood)
  for(let i=0;i<4;i++){
    const a=(i-2)*.629,b=a+.601,end=1.987+.029*sin(i*3.78)
    pane([a+.058,end,4.192],[b+.059,end-.016,4.164],[b,2.777,4.072],[a,2.777,4.072],
      135,1,1,0xffffff,[i*.25,1,i*.25+.244,1,i*.25+.244,0,i*.25,0])
  }
  tiledRoof(site,0,3.826,.13,18.69,9.481,3.394)
  for(let i=0;i<24;i++){
    const u=-8.497+i*.709
    box(u,3.068,4.593,.106,.128,2.189,beamWood,101)
  }
  pane([-8.9,3.06,5.842],[8.9,3.06,5.842],[8.9,3.682,3.613],[-8.9,3.682,3.613],103,6.9,1.122,0xbabfc0)
  box(0,3.023,5.772,17.958,.158,.19,trim,101)
  plate(0,3.602,5.82,4.179,1.08,128)
  for(const x of [-7.96,-3.161,3.161,7.96]){
    box(x,1.515,5.39,.176,3.047,.174,timber,102)
    box(x,.141,5.39,.279,.313,.319,0x776a5e,100)
    for(const s of [-1,1])site.beam([x,2.353,5.39],[x+s*.567,2.961,5.39],.102,beamWood,101)
  }
  for(let i=-5;i<=5;i++)if(i!==0)lantern(site,1.448*i,2.405,5.706,.193,abs(i)%2===0)
  plate(-2.295,1.119,5.368,.855,1.382,137,-.219)
  for(const x of [-2.635,-1.952])box(x,.517,5.306,.062,1.011,.067,timber)
  for(const x of [-6.395,5.934]){
    prop('bench',x,0,4.541,0,1.39)
    prop('inn',x+.393,.704,4.573,.42,.661)
  }
  // A stone-paved garden, timber steps, outdoor tables and a drinks machine.
  box(0,-.923,7.426,21.36,.925,3.892,0xcabda8,114,2.34)
  for(let i=0;i<3;i++)box(0,-.45+.151*i,5.89,4.43,.149,2.15-i*.672,0xc4b79f,113,2.632)
  for(const s of [-1,1]){
    prop('cafe',s*5.014,-.457,7.412,PI/2+s*.293,1.042)
    prop('trail',s*6.432,-.461,8.799,0,1.17)
    prop('seat',s*6.903,-.461,7.685,.162)
    prop('round',s*7.046,-.461,6.886,.947)
    prop('sconce',s*3.176,1.644,5.483,0,.939)
    site.flag(s*8.241,5.343,s===1?129:130,.429*s)
  }
  prop('crate',9.406,-.456,7.735,1.268)
  prop('bucket',9.76,.021,7.786,.87)
  site.vending(-9.244,-.462,6.696)
  for(const x of [-8.714,-7.277,7.939])prop('box',x,-.463,8.89,0,1.02)
  site.apron(9.364,10,114,0xd6ceb8,-.452)
}

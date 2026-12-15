import type {Course} from '../../course'
import {sights} from '../../tour'
import type {Site} from './site'

const {PI,cos,sin}=Math
const iron=0x2f3636,paint=0x335054,cream=0xeee5cd,red=0xa23927,steel=0x929792,cable=0x21231f
export const service=sights.find(p=>p.id==='workshop')!
export const bayDepth=25
export const bayFloor=.18
export function bayPose(c:Course){
  const p=c.at(service.s,service.side*bayDepth)
  return {...p,y:p.y+bayFloor,pitch:0,heading:p.heading+service.side*PI*.5+PI,bend:0}
}

function hangar(site:Site){
  const {box,beam,rod,pane,plate,prop}=site
  // Raised sill, sealed concrete floor, inspection strip and steel skirting.
  box(0,-.822,.28,24.666,1.637,14.082,0xb8b7ac,105)
  pane([-11.99,0,6.65],[11.99,0,6.65],[11.99,0,-6.44],[-11.99,0,-6.44],151)
  box(0,.632,-6.36,24,1.266,.197,0x9eb2ae,114)
  box(0,1.28,-6.278,24,.09,.081,red)
  box(0,2.048,-6.36,24,1.436,.154,0xfff6df,104,2.58)
  box(0,4.979,-6.36,24,.62,.154,0xd6e1db,110,3.15)
  box(0,2.763,-6.313,24,.114,.251,iron)
  // Steel-framed clerestory with an alternating run of clear upper panes.
  for(let i=0;i<32;i++){
    const x=(i-15.5)*.74
    if(i<11||i>20){
      // A row of open louvres under the frosted clerestory.
      box(x,4.341,-6.373,.74,.708,.029,i%4===0?0xb4c9ce:0x8eabb7,152)
      if(i%3===1)box(x,3.371,-6.373,.735,1.194,.028,0xabbab6,152)
      else pane([x-.369,3.711,-6.323],[x+.369,3.711,-6.323],[x+.369,3.993,-6.711],[x-.369,3.993,-6.711],152,1,1,0x98a4a6)
    }
    else box(x,3.746,-6.373,.74,1.93,.04,0xeaead7,110,3.1)
    box(x-.37,3.737,-6.292,.037,1.967,.091,paint)
  }
  for(const y of [3.988,4.691])box(0,y,-6.301,24,.056,.11,iron)
  for(const side of [-1,1]){
    const x=11.89*side
    box(x,1.02,0,.19,2.046,12.903,0xabb6b4,114)
    box(x,4.627,0,.21,1.209,12.903,0xeeeace,110)
    box(x,1.276,0,.25,.103,12.896,red)
    box(x,2.056,0,.277,.103,12.896,iron)
    box(x+side*.01,3.649,0,.04,.781,12.77,0x9fb5b7,152)
    for(let i=-4;i<=3;i++)if(i%3===0)box(x,2.654,(i+.5)*1.56,.04,1.186,1.56,0x879fa3,152)
    for(let i=-8;i<=8;i++)box(x,3.048,i*.78,.14,2.02,.04,paint)
    box(x,3.252,0,.177,.055,12.846,iron)
    pane([-12.48,5.241,6.986*side],[12.48,5.241,6.986*side],[12.48,7.236,0],[-12.48,7.236,0],110,7.62,1.82,0xabb7b6)
    beam([-12.49,5.2,6.987*side],[12.49,5.2,6.987*side],.18,paint)
    rod([12.321,5.089,6.97*side],[-12.321,5.089,6.97*side],.167,0x697370)
    for(let j=0;j<4;j++){
      const z=side*(.48+1.515*j)
      box(0,7.085-.288*Math.abs(z),z,24.95,.126,.107,0x515755)
    }
    for(const x0 of [-12.1,12.1]){
      pane([x0,5.14,0],[x0,5.14,side*6.394],[x0,5.376,side*6.387],[x0,7.19,0],110,2.27,.56,0xdfdecc)
      beam([x0,7.212,0],[x0,5.237,6.983*side],.18,paint)
      rod([x0,-.62,side*6.726],[x0,5.044,side*6.974],.142,steel)
    }
  }
  // Roof trusses and secondary bracing. Leave the first bay fully open.
  for(const x of [-11.82,-7.24,-3.91,3.91,7.24,11.82]){
    for(const d of [-1,1]){
      const z=d*6.288
      box(x,2.664,z,.217,5.36,.186,iron)
      box(x,.241,z,.383,.482,.398,0xd3caba,115)
      box(x,1.379,z,.233,.947,.201,paint)
      beam([x,4.084,z],[x,5.107,z-d*1.239],.142,paint)
      beam([x,5.258,6.953*d],[x,7.117,0],.194,iron)
      for(let j=0;j<4;j++){
        const z1=d*j*1.55
        beam([x,5.118,z1],[x,6.913-j*.405,z1],.066,iron)
        beam([x,5.118,z1+d*1.55],[x,6.913-j*.405,z1],.068,iron)
      }
    }
    box(x,5.093,0,.161,.183,13.498,iron)
  }
  box(0,4.639,6.366,23.877,1.121,.22,0xede9d6,110,3.2)
  box(0,4.019,6.366,23.872,.114,.366,paint)
  for(const x of [-9.63,-5.62,5.62,9.63]){
    const w=Math.abs(x)<6?3.397:4.239
    if(x<0||x>9){
      box(x,1.982,6.33,w,3.967,.09,0xbfc9bf,109,2.45)
      box(x,.051,6.34,w,.118,.182,iron)
    }
    box(x,3.981,6.165,w,.216,.523,0x90998f,109)
  }
  plate(0,4.657,6.57,5.562,1.337,133,0,iron,.145)
  plate(0,3.755,-6.164,5.117,1.291,134,0,iron,.117)
  plate(-9.625,2.14,6.451,1.474,1.996,132)
  plate(-10.079,1.945,-6.163,1.078,1.432,132)
  // Shop lights hang below the torsion bars. The same position is used
  // for the reflected line of light in auto.frag.glsl.
  for(const side of [-1,1]){
    for(const x of [side*2.29,side*8.79]){
      const len=Math.abs(x)>5?3:5
      box(x,4.431,0,.214,.101,len*1.78,0x858f8f)
      for(let k=0;k<len;k++){
        const z=(k-(len-1)*.5)*1.78
        for(const u of [-.058,.058])box(x+u,4.331,z,.047,.049,1.657,0xfafbe7,92)
        box(x,4.38,z,.232,.047,1.744,0xc4c8b9)
      }
      for(const z of [-2,2]){
        rod([x,4.448,z],[x,6.479,z],.024,iron)
        beam([x,5.796,z],[side*3.91,5.796,z],.04,iron)
      }
    }
    for(const z of [-3.968,.91,4.123])prop('lamp',side*5.68,3.593,z,0,1.122)
    prop('spot',side*2.34,5.201,6.948,PI,.737)
  }
  for(let i=0;i<16;i++){
    const point=(j:number):[number,number,number]=>[j*1.434-11.47,4.688-.382*Math.abs(sin(j*PI/4)),-5.936]
    rod(point(i),point(i+1),.029,cable)
  }
  for(const x of [-3.68,3.68]){
    rod([x,.17,-6.087],[x,4.898,-6.087],.086,steel)
    box(x,1.598,-6.057,.306,.468,.261,0x535250)
    for(const h of [.812,2.469,4.219])box(x,h,-6.093,.113,.072,.152,iron)
  }
  site.apron(7.304,12)
}

function lift({box,rod,beam}:Site,x:number,z:number){
  for(const side of [-1,1]){
    const dx=x+side*1.51
    box(dx,.043,z,.446,.086,.647,iron)
    box(dx,1.927,z,.254,3.836,.354,0xffb498,111,1.46)
    box(dx,1.891,z,.285,3.422,.229,0x64251b)
    box(dx-side*.111,1.768,z,.103,3.258,.041,0x252929)
    box(dx,.527,z,.367,.501,.426,0xfa947d,111,1.41)
    for(const h of [.235,.626,1.868,2.88,3.466])rod([dx-.076,h,z+.126],[dx-.076,h,z+.21],.053,steel)
    for(const a of [-.131,.131])box(dx+a,1.97,z,.022,3.69,.396,0x922b1e)
    box(dx,2.701,z+.201,.141,.252,.051,iron)
    for(const a of [-.078,0,.078])box(dx,2.711+a,z+.234,.084,.044,.032,a===0?0xa83e2b:0xbab295)
    rod([dx,.39,z+.071],[dx,3.744,z+.071],.081,steel)
    box(dx,1.7,z+.19,.174,.383,.06,cream)
    for(const d of [-1,1]){
      const end=x+side*.782
      beam([dx,.198,z+d*.103],[end,.198,z+d*1.181],.146,0xd69d35)
      box(end,.294,z+d*1.181,.229,.043,.213,0x1e231f)
      rod([end,.194,z+d*1.181],[end,.311,z+d*1.181],.122,steel)
    }
  }
  box(x,3.78,z,3.176,.17,.197,red)
  box(x,3.803,z+.105,.827,.092,.018,cream)
  rod([x-1.481,3.957,z],[x+1.481,3.957,z],.058,iron)
}

function tools(site:Site){
  const {box,plate,prop,rod}=site
  lift(site,-6.12,-.273)
  lift(site,6.096,.37)
  // Benches, a peg board and wall storage.
  for(const x of [-7.27,-2.22,2.41,7.18]){
    box(x,.856,-5.664,2.736,.088,.852,0xc0976e,102,1.313)
    for(const u of [-1,1])for(const v of [-1,1])box(x+u*1.231,.415,-5.664+v*.286,.093,.864,.097,paint)
    box(x,.183,-5.669,2.51,.058,.773,iron)
    box(x,1.529,-6.158,2.781,1.145,.117,0x8d7254,101,1.412)
    box(x,2.17,-6.056,2.854,.081,.38,paint)
    prop('tube',x,2.092,-5.961,0,1.69)
    box(x,2.096,-5.925,1.57,.034,.02,0xffeab5,92)
    for(const delta of [-.533,0,.533])prop('spanner',x+delta,1.33,-6.051,0,1.18)
    prop('chest',x+.622,.897,-5.756)
    prop('vice',x-.875,.906,-5.365,-.22)
    prop('can',x-.53,.212,-5.65,.157)
    prop('oil',x-.184,.91,-5.525,-.215)
    prop('case',x+.594,.211,-5.709,.07)
  }
  for(const x of [-9.049,4.45,9.816]){
    prop('rack',x,0,-5.171,0,1.4)
    plate(x,1.29,-5.374,1.161,2.26,145,0,0x282b29,.22)
  }
  for(const x of [-4.5,-8.13,9.49]){
    box(x,.663,-4.234,1.211,1.277,.738,0x91291b)
    plate(x,.671,-3.841,1.128,1.195,144)
    prop('case',x-.185,1.304,-4.14,.18)
  }
  prop('welder',-5.174,0,-3.41,.26)
  prop('welder',7.94,0,-2.418,-.873)
  prop('cart',-5.23,0,-2.576,.32)
  prop('cart',5.837,0,3.75,-.873)
  prop('stool',-1.109,0,-4.96,.31)
  prop('stool',2.803,0,-4.947,.57)
  prop('trolley',8.329,0,3.86,-.37)
  prop('ladder',-9.39,0,-1.79,.27,1.319)
  for(const x of [-3.67,3.67,7.47])prop('red',x,.29,6.179,-.64)
  for(const [x,z,num] of [[4.601,-3.063,4],[4.88,-2.275,2],[-4.903,2.34,3],[-8.29,7.58,3],[-9.061,7.72,2]]){
    const scale=1.24
    for(let j=0;j<num;j++)prop('tyre',x,(j+.5)*.2036,z-.3*scale,(j%2)*.047,scale,PI*.5)
  }
  prop('tyre',5.603,0,-2.65,1.286,1.195)
  for(let i=0;i<19;i++){
    const at=(j:number):[number,number,number]=>[-4.75+cos(.37*j)*.463,.021,-2.045+sin(.37*j)*.598]
    rod(at(i),at(i+1),.038,cable)
  }
  for(const x of [-7.154,9.051,10.05]){
    prop('drum',x,0,6.977,.768*x)
    prop('oil',x,.932,6.977,2.85)
  }
  site.flag(-11.178,8.93,136,-.707)
  site.flag(10.299,9.08,136,.569)
  site.vending(-10.714,0,6.847)
}

export function workshop(site:Site){
  hangar(site)
  tools(site)
}

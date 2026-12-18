import type {Course} from '../course'
import {profiles,railAt,type Guardrails,type Rail} from '../physics/guardrails'
import {Batch,point,type Point} from './batch'

type Locate=(ds:number,x:number,h:number)=>Point
const folds=[[.076,.408],[.04,.46],[-.043,.502],[-.043,.547],[.028,.60],
  [.028,.635],[-.043,.684],[-.043,.731],[.04,.774],[.076,.829]]

// Use the same cross-section and paint on the mounted and loose pieces.
function span(b:Batch,kind:Rail,at:Locate){
  switch(kind){
    case 'beam':
      for(let i=1;i<folds.length;i++){
        const [x,h]=folds[i-1],[X,H]=folds[i]
        b.face(at(0,x,h),at(2,x,h),at(2,X,H),at(0,X,H),0xc7c6bd,56,1,.08,.93+.07*Math.cos(i))
      }
      break
    case 'wood':
      for(const h of [.41,.736])b.bar(at(0,.167,h),at(2,.167,h),.089,0x674d3c,102)
      break
    case 'bridge':
      for(const h of [.452,.711,.957])b.bar(at(0,.20,h),at(2,.20,h),h>.9?.14:.075,0xd14e36,93)
      break
    case 'tube':
      for(const [h,r] of [[.462,.025],[.695,.023],[.903,.049]])b.tube(at(0,.134,h),at(2,.134,h),r,0x544943,6)
      break
    case 'city':
      b.bar(at(0,.35,.97),at(5,.35,.97),.10,0xbbc7cd)
  }
}

export const railTypes=Object.keys(profiles) as Rail[]
export function looseRail(kind:Rail){
  const b=new Batch(),spec=profiles[kind]
  const length=kind==='city'?5:2
  span(b,kind,(ds,x,h)=>[x-spec.offset,h-spec.height,length*.5-ds])
  if(kind==='tube'||kind==='wood'||kind==='bridge'){
    for(const z of [-.9,.9])b.box([0,0,z],.062,spec.depth,.067,kind==='wood'?0x503523:0x454341)
  }
  return b
}

function post(b:Batch,kind:Rail,s:number,side:number,heading:number,at:Locate,base:Locate,bent:number){
  if((kind==='beam'||kind==='wood')&&s%4!==0&&!bent)return
  if(bent){
    const p=profiles[kind],wood=kind==='wood'
    const color=wood?0x735341:kind==='bridge'?0x983e30:kind==='tube'?0x50483e:0x919590
    const foot=base(0,p.offset,kind==='city'?.73:0),tip=at(0,p.offset,p.height+.14)
    b.bar(foot,tip,wood?.15:.117,color)
    b.box(tip,.146,.072,.145,0x59514a,heading)
    return
  }
  if(kind==='city')b.bar(at(0,.35,.05),at(0,.35,1.02),.105,0xbbc7cd)
  if(kind==='wood'){
    b.tube(at(0,.248,-.31),at(0,.248,.871),.106,0x735341,9,102)
    b.box(at(0,.248,.871),.179,.064,.179,0x323737,heading)
  }
  if(kind==='bridge'){
    b.box(at(0,.222,.561),.122,.827,.14,0x983e30,heading,93)
    if(s%10===0)b.box(at(0,.191,.758),.177,.081,.187,0xf2d39e,heading,57)
  }
  if(kind==='tube'){
    b.box(at(0,.136,.543),.09,.807,.11,0x50483e,heading)
    b.box(at(0,.136,.907),.128,.085,.144,0x736451,heading)
    if(s%12===0)b.box(at(0,.133,.688),.134,.077,.157,0xd4be87,heading,57)
  }
  if(kind==='beam'){
    b.box(at(0,.165,.37),.125,.904,.137,0xc2c5c0,heading)
    b.box(at(0,.165,.819),.137,.019,.148,0x656b66,heading)
    for(const y of [.472,.615,.752])b.box(at(0,.004,y),.065,.036,.087,0x6d6f6d,heading)
    if(s%8===0&&s!==0){
      b.bar(at(0,.166,.812),at(0,.166,1.052),.032,0xe2dbc6)
      b.box(at(0,.166,1.05),.14,.14,.075,0xe4ddd2,heading)
      b.box(at(0,.166,1.05),.108,.108,.084,side<0?0xe49a27:0xeeeee2,heading,57)
    }
  }
}

export function guardTile(course:Course,start:number,damage?:Guardrails){
  const b=new Batch(),length=course.id==='pass'?2:5
  for(let s=start;s<start+100;s+=length)for(const side of [-1,1]){
    const kind=railAt(course,s,side)
    if(!kind)continue
    const l=damage?.fold(s,side)??0,r=damage?.fold(s+length,side)??0
    const base:Locate=(ds,x,h)=>point(course.at(s+ds,side*(course.edge(s+ds,side)+x)),h)
    const at:Locate=(ds,x,h)=>{
      const bend=ds?r:l
      return base(ds,x+bend,h-bend*(kind==='city'?.24:.43))
    }
    if(!damage?.missing(s,side))span(b,kind,at)
    else if(kind!=='city'){
      // The torn beam exposes its low anchor plinth and crushed posts.
      // The inner face stays aligned with the remaining collision edge.
      b.bar(base(0,l+.103,.134),base(length,r+.103,.134),.36,0x8d8375,115)
      b.bar(base(0,l+.025,.349),base(length,r+.025,.349),.167,0x62605c,56)
      for(const t of [.18,.48,.82]){
        const p=l+(r-l)*t
        b.bar(base(length*t,p+.026,.375),base(length*t+.17,p+.21,.53),.098,0x857865,56)
      }
    }
    post(b,kind,s,side,course.at(s).heading,at,base,l)
  }
  return b
}

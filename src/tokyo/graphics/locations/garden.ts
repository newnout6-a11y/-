import {random} from '../../course'
import type {Specimen,Seed} from '../grove'
import type {Caldera} from '../terrain'
import type {Site} from './site'

const {sin,cos,abs,PI}=Math

/** Site-specific planting beyond the road cut. Sparse fans of silver grass
 * are grouped in drifts of different heights, interspersed with wild ferns. */
export function border(site:Site,ground:Pick<Caldera,'height'>,row:Seed[],plants:Specimen[]){
  const {place,b,at}=site
  const high=place.id==='fuji'||place.id==='sky'
  const lake=place.id==='pier'||place.id==='lake'
  const woodland=place.id==='cedars'
  const rand=random(place.s*38+703)
  const level=(x:number,z:number)=>ground.height(x,z)
  const room=(x:number,z:number,limit:number)=>{
    let s=place.s
    for(let i=0;i<3;i++){
      const p=site.road.at(s)
      s+=(x-p.x)*sin(p.heading)-(z-p.z)*cos(p.heading)
    }
    const p=site.road.at(s)
    const offset=place.side*((x-p.x)*cos(p.heading)+(z-p.z)*sin(p.heading))
    return offset-site.road.edge(s,place.side)>limit
  }
  const tuft=(x:number,z:number,size:number,autumn:boolean)=>{
    const y=level(x,z)-size*.209
    if(y< -82.14||!room(x,z,.16+size*.832))return
    const u=.504+.25*Math.floor(rand()*2),v=autumn?.504:.754
    const a=rand()*PI
    const shade=.77+.252*rand()
    for(let i=0;i<2;i++){
      const theta=a+i*1.658,len=size*(.873+.167*rand())
      const dx=cos(theta)*len*.586,dz=sin(theta)*len*.586
      const drift=.107*len
      b.face([x-dx,y,z-dz],[x+dx,y,z+dz],[x+dx+drift,y+len,z+dz],
        [x-dx+drift,y+len,z-dz],autumn?0xffead3:0xd9dfbf,88,1,1,shade,
        [u,v+.242,u+.242,v+.242,u+.242,v,u,v])
    }
  }
  const tree=(x:number,z:number,h:number,id:number,color:number)=>{
    const y=level(x,z)
    if(y< -81.98||!room(x,z,1.12+h*.163))return
    row.push({p:[x,y-.173,z],h,angle:rand()*PI*2,color,light:.831+rand()*.117,sun:.919,species:id})
  }
  const scatter=(x:number,z:number,r:number,rock=false)=>{
    const y=level(x,z)
    if(y< -82.04||!room(x,z,rock?1.794*r:.636*r))return
    const id=rock?Math.floor(rand()*6):7+Math.floor(rand()*3)
    plants.push({id,p:[x,y-(rock?.27*r:.048),z],angle:rand()*PI*2,scale:[r,r*.866,r],shade:.85+.18*rand()})
  }
  const width=high?12:woodland?4:place.id==='workshop'?13.4:10.9
  const depth=high?4.27:woodland?16:lake?5.13:8.09
  const far=high?71:woodland?27:lake?12:18
  const count=high?3060:lake?386:692
  for(let i=0;i<count;i++){
    const x=(rand()-.5)*86
    const z=site.setback-(5.14+place.apron)-rand()**1.196*(far+3)
    if(abs(x)<width&&z>-depth)continue
    if(woodland&&abs(x)<3.72)continue
    if(lake&&abs(x)<width+3.1)continue
    const [u,,v]=at(x,0,z)
    const group=sin(.324*u+.19*v)+.78*sin(.493*v-.043*u)
    const h=(high?1.753:1.171)*(.643+rand()*.61)*(.937+.243*group)
    tuft(u,v,h,high||rand()<.167)
    if(i%19===0&&z> -21)scatter(u,v,1.12+rand()*2.437)
    if(i%42===0&&z> -22)scatter(u,v,rand()*.881+.48,true)
    if(high&&z< -4&&abs(x)<34){
      for(let k=0;k<2;k++)tuft(u+rand()*1.42,v+rand()*1.36,h*(.817+rand()*.45),true)
    }
  }
  for(const side of [-1,1]){
    for(let k=0;k<17;k++){
      const x=side*(width+1.713+rand()*(high?16:12)),z=rand()*9-4
      const [u,,v]=at(x,0,z)
      if(!high&&(!lake||k%6===0)&&k%4===0)tree(u,v,4.678+rand()*4.13,k%3+4,k%4?0xc4da8e:0xe9a846)
      scatter(u,v,(woodland?2.74:1.499)+rand()*.617,true)
      scatter(u+1,v,rand()*1.23+2.64)
    }
  }
  if(high)for(let k=0;k<46;k++){
    const x=(rand()-.5)*75,z=-5.697-rand()*29.347
    const [u,,v]=at(x,0,z)
    // Low colour under the sight line. Keep the summit free of trunks.
    const flank=.7467*(u-1080.43)-.6651*(v-397.94)
    const scaled=place.id==='fuji'?Math.min(1,abs(flank)/36):.776
    if(place.id==='fuji'&&abs(flank)<9.5)continue
    const h=(2.263+rand()*5.321)*scaled
    tree(u,v,h,4+Math.floor(4*rand()),k%4?0xc9d283:0xe89742)
  }
}

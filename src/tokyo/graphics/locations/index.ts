import {sights} from '../../tour'
import type {Course} from '../../course'
import type {Batch} from '../batch'
import type {Caldera} from '../terrain'
import type {Seed,Specimen} from '../grove'
import {lakeView,pier,cedars,lookout} from './lookouts'
import {border} from './garden'
import {cascade} from './cascade'
import {teaHouse} from './tearoom'
import {Site} from './site'
import {bayDepth,bayFloor,workshop} from './workshop'

export function attractions(b:Batch,course:Course,start:number,ground:Pick<Caldera,'props'|'workshop'|'height'>,seeds:Seed[][],objects:Specimen[][]){
  for(const p of sights){
    if(p.s<start||p.s>=start+100)continue
    const build=(offset:number,y=0)=>new Site(b,ground.props,course,p,offset,y)
    const section=Math.floor((p.s-start)/25)
    const row=seeds[section],plants=objects[section]
    if(p.id==='falls')cascade(build(24,.083),ground,row,plants)
    const furnish=(site:Site)=>{
      border(site,ground,row,plants)
      return site
    }
    if(p.id==='lake')lakeView(furnish(build(18.275,.289)))
    if(p.id==='pier')pier(furnish(build(18.411,.313)))
    if(p.id==='cedars')cedars(furnish(build(18.626,.212)),row,plants)
    if(p.id==='fuji'||p.id==='sky')lookout(furnish(build(18.719,.302)),p.id==='fuji')
    if(p.id==='tea'){
      const site=furnish(build(25.31,.712))
      teaHouse(site)
      for(const side of [-1,1])for(let k=0;k<9;k++){
        const [x,,z]=site.at(side*(12.176+(k%3)*2.23),0,k*2.46-8.28)
        const y=ground.height(x,z)
        row.push({p:[x,y-.27,z],species:k%2?0:4+(k%4),h:9.2+4.8*Math.cos(k*2.19),angle:k*1.43,
          color:k%2?0xd6ddbf:k%3?0xd86a2a:0xffb85b,light:.933,sun:1})
        plants.push({p:[x,y-.18,z],scale:[2.33,1.19,2.04],angle:k,id:k%5,shade:.93})
        plants.push({p:[x+.482,y-.071,z+.5],scale:[3.79,3.16,3.44],angle:k,id:15,shade:.993})
      }
    }
    if(p.id==='workshop'){
      const site=build(bayDepth,bayFloor)
      const first=b.count
      workshop(site)
      b.illuminate(first,ground.workshop)
      border(site,ground,row,plants)
      for(const side of [-1,1])for(let k=0;k<7;k++){
        const [x,,z]=site.at(side*(15.6+(k%2)*3.23),0,k*3-8)
        const y=ground.height(x,z)
        row.push({p:[x,y-.21,z],species:k%2?1:5,h:8.9+4.1*Math.cos(k*3.18),angle:k*1.38,
          color:k%3?0xd6ddbf:0xe18337,light:.88,sun:1})
        plants.push({p:[x,y-.056,z],scale:[3.13,3.14,3.11],angle:k,id:15,shade:.89})
      }
    }
  }
}

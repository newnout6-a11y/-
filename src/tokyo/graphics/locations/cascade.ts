import type {Seed,Specimen} from '../grove'
import type {Caldera} from '../terrain'
import type {Point} from '../batch'
import {random} from '../../course'
import type {Site} from './site'

const {PI,cos,sin}=Math

/** A drop uses time of flight for its vertical coordinate. Water therefore
 * stretches as it accelerates. Adjacent streams split at the rocky shelf. */
function drop(site:Site,a:Point,end:Point,width:number,seed:number,wide:number){
  const count=Math.max(4,Math.ceil(width*6)),steps=13
  const point=(i:number,j:number):Point=>{
    const t=j/steps,k=i/count-.5
    const height=t*(.148+.852*t)
    const sweep=width*k*(1+(wide-1)*height)
    const fringe=sin(8.14*k+seed)*.18+cos(26.3*k)*.072
    return [a[0]+(end[0]-a[0])*t+sweep+.063*sin(13*k+seed+4.79*t),
      a[1]+(end[1]-a[1])*height+.092*cos(k*7.28+seed)*(1-t),
      a[2]+(end[2]-a[2])*t+fringe*(1.04+.21*sin(11*t+seed))]
  }
  const uv=(i:number,j:number)=>[i/count*(.371+.042*width)+seed,j/steps]
  for(let i=0;i<count;i++)for(let j=0;j<steps;j++){
    site.pane(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),
      153,1,1,width>1.14?0xd5e2e4:0x82a5ad,
      [...uv(i,j),...uv(i+1,j),...uv(i+1,j+1),...uv(i,j+1)])
  }
}

export function cascade(site:Site,ground:Pick<Caldera,'height'>,trees:Seed[],scans:Specimen[]){
  const {at,pane,box,prop,rod}=site
  const rand=random(5794)
  const model=(id:number,x:number,y:number,z:number,scale:Point,angle:number,s=.86)=>
    scans.push({id,p:at(x,y,z),scale,angle:site.angle+angle,shade:s})
  const yAt=(x:number,z:number)=>{
    const p=at(x,0,z)
    return ground.height(p[0],p[2])-site.origin.y
  }
  const tree=(x:number,z:number,h:number,id:number,color:number,y=yAt(x,z))=>{
    trees.push({p:at(x,y-.241,z),species:id,h,angle:rand()*6.28,color,light:.893+rand()*.146,sun:.87})
  }
  // Mossy, uneven lips and a narrow chute cut through the outcrop.
  for(const side of [-1,1]){
    for(let i=0;i<7;i++){
      const x=side*(6.39+i*4.875)
      const depth=-1.29-.084*i+rand()*.59
      const h=3.916+rand()*1.47
      model(6,x,-2.456-.2*rand(),depth,[2.311+rand(),h,1.69+rand()],side*.106+(rand()-.5)*.26)
      for(let k=0;k<5;k++){
        const u=x+rand()*4.66,z=-8.41-rand()*8.24
        tree(u,z,6.23+rand()*11.494,k%3?Math.floor(rand()*3):4+Math.floor(rand()*4),
          k%3?0xc1ddbe:rand()<.42?0xdf8b42:0xbed28a)
      }
      const dry=Math.abs(x)>17
      if(dry)tree(x,4.914+rand()*3.056,9.013+rand()*7.88,Math.floor(rand()*4),0xd8deb9)
      for(let j=0;j<7;j++){
        const u=x+rand()*3.17,z=rand()*8.09+1.2,h=.68+rand()*(dry?.923:2.26)
        const level=yAt(u,z)
        model(Math.floor(rand()*6),u,level-.127*h,z,[h*1.1,h*.739,h],rand()*2*PI,.712+rand()*.33)
        model(rand()<.39?15:7+Math.floor(rand()*3),u+.273,level-.096,z+.472,[3.31,3.76,3.3],rand()*6,.93)
      }
    }
    for(let j=0;j<9;j++){
      const y=j*1.669-1.82,x=side*(4.143+rand()*1.58)
      const z=1.466-j*.49
      model(j%6,x,y,z,[2.69,2.403,1.633],rand()*1.11,.75)
      model(7+j%3,x-.289*side,y+.613,z+1.23,[2.94,3.167,2.893],rand()*6,1.12)
    }
    for(let i=0;i<4;i++)tree(side*(9.51+rand()*5.78),5.09+rand()*5.42,6.81+rand()*3.29,4+i,side>0?0xdd6023:0xc3da7f)
  }
  for(let i=-2;i<=2;i++)model(2+Math.abs(i),i*2.87,5.533,-1.39+rand()*.483,[2.462,1.81,2.38],rand()*.551,.764)
  model(6,-.36,-2.37,-.73,[2.598,4.16,1.634],.084,.666)
  tree(-6.75,-1.84,5.783,6,0xb9d861,8.536)
  tree(4.45,-3.914,5.16,5,0xd99b42,11.267)
  drop(site,[-.721,13.232,-7.53],[-.42,6.626,-.17],3.451,.16,1.24)
  drop(site,[1.039,12.256,-4.889],[.522,6.459,.482],.853,.81,1.53)
  drop(site,[-1.716,12.93,-5.861],[-2.412,6.674,.319],.552,.67,1.21)
  drop(site,[-.623,6.901,-.817],[-1.574,-2.186,3.88],1.91,.518,1.726)
  drop(site,[1.142,6.972,-.763],[.936,-2.16,4.03],1.253,.872,1.248)
  drop(site,[2.251,6.776,-.22],[2.814,-2.047,3.072],.315,.323,2.19)
  drop(site,[-2.271,6.834,-.53],[-2.987,-2.207,3.745],.444,.73,1.816)
  // The pool actually cuts into the baked height field.
  pane([-10,-2.064,10],[10,-2.064,10],[10,-2.064,-2],[-10,-2.064,-2],82)
  for(const [x,y,z,w,d] of [[-1,-2.027,4.2,11,5],[.82,6.778,-.372,5,3],[-1.15,6.862,-.09,4.86,1.942]]){
    pane([x-w*.5,y,z+d*.5],[x+w*.5,y,z+d*.5],[x+w*.5,y,z-d*.5],[x-w*.5,y,z-d*.5],154)
  }
  // Visitor viewing plank and seats either side of the wet rocks.
  box(0,-.072,10.072,13.126,.267,3.981,0xceaa85,112,2.472)
  for(let i=-3;i<=3;i++){
    rod([i*2.121,-3.746,8.165],[i*2.121,1.023,8.165],.176,0x4f4436,101)
  }
  for(const y of [.522,.951])box(0,y,8.173,13.144,.097,.111,0x514133,101)
  for(const s of [-1,1]){
    prop('bench',s*4.319,.075,10.505,PI+s*.13,1.39)
    prop('trail',s*5.865,.075,8.806,.21,1.172)
  }
}

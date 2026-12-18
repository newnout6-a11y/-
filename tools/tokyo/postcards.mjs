// Photograph the running Unity environment for the field guide. No separate
// promotional scene: camera, terrain, time of day and props all come from it.
import {playtest} from '../../tests/tokyo-preview.mjs'
import {sights} from '../../src/tokyo/tour.ts'
import {Course} from '../../src/tokyo/course.ts'
import {firstPhoto} from '../../src/tokyo/lens.ts'
import {resolve} from 'node:path'

const course=new Course('pass')
const picks=process.argv.slice(2)
await playtest('postcards',async({page,boot,folder})=>{
  await boot()
  await page.addStyleTag({content:'#ui{visibility:hidden!important}'})
  await page.evaluate(()=>{
    const stage=window.__touge
    if(!stage)throw new Error('Use the Unity build for postcards')
    const original=stage.draw.bind(stage)
    window.card=null
    stage.draw=(t,q)=>{
      const a=window.card
      if(!a)return original(t,q)
      const {s,x,photo}=a
      original(t,{...q,place:stage.world.course.at(s,x),photo,
        distance:s,showroom:0,headlights:false,free:true,follow:0})
      stage.world.hero.root.visible=false
      stage.world.light.uHero.value.x=100000
      a.frames++
    }
  })
  for(const p of sights){
    if(picks.length&&!picks.includes(p.id))continue
    const x=p.side*(5.02+p.apron*.38)
    const photo=firstPhoto(course,p.s,x,0)
    // Reserve the lower third of the image for the paper guide caption.
    photo.focus+=p.id==='falls'?.45:p.id==='pass'?1.06:.72
    photo.fov*=p.id==='pass'?.88:p.id==='tea'?1.24:1.03
    if(p.id==='pass')photo.angle=2.433
    if(p.id==='fuji')photo.angle-=.107
    const offset=({sky:5.94,pier:3.24,tea:3.19,workshop:3.88})[p.id]??0
    await page.evaluate(card=>{
      window.card=card
      window.__touge.dirty=true
    },{s:p.s+offset,x,photo,frames:0})
    await page.waitForFunction(()=>window.card.frames>12)
    await page.screenshot({path:resolve(folder,p.id+'.png')})
    console.log(p.id)
  }
},{width:1400,height:1400})

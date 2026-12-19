import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

// Lock the camera to the car and change the environment in one step.
// Nothing else should move across this patch of the rear window.
await playtest('lacquer',async({page,boot,screen,press})=>{
  await boot()
  await press('sound')
  await press('play')
  await screen('drive')
  await page.waitForFunction(()=>window.__touge.snapshot.showroom===0)
  const result=await page.evaluate(async()=>{
    const stage=window.__touge
    const draw=stage.draw.bind(stage)
    const shot={...stage.snapshot,orbit:.42}
    const preview=document.createElement('canvas')
    preview.width=140;preview.height=37
    const ctx=preview.getContext('2d',{willReadFrequently:true})
    stage.draw=()=>{}
    stage.dirty=true
    const render=(distance,t)=>new Promise(resolve=>{
      stage.shutter=canvas=>{
        stage.shutter=undefined
        ctx.drawImage(canvas,673,398,140,37,0,0,140,37)
        resolve(ctx.getImageData(0,0,140,37).data)
      }
      draw(t,{...shot,distance,place:stage.world.course.at(distance,1.81)})
    })
    const changes=[]
    try{
      await render(0,10)
      let last=await render(44,10.23)
      for(let i=1;i<27;i++){
        const frame=await render(44,10.23+i/60)
        let diff=0
        for(let k=0;k<frame.length;k++)diff+=Math.abs(frame[k]-last[k])
        changes.push(diff/(frame.length*.75))
        last=frame
      }
    }finally{
      stage.draw=draw
    }
    const sum=changes.reduce((a,b)=>a+b,0)
    return {sum,largest:Math.max(...changes)/sum,steps:changes.filter(c=>c>.45).length}
  })
  console.log('Rear glass, total change and largest single-frame fraction',result)
  assert.ok(result.sum>9,'reflection never reached the glass')
  assert.ok(result.largest<.43&&result.steps>=5,'abrupt cube swap')
})

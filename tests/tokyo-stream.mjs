import assert from 'node:assert/strict'
import {playtest} from './tokyo-preview.mjs'

await playtest('road-worker',async({page,boot,press,screen})=>{
  await boot()
  await press('sound')
  await press('play')
  await screen('drive')
  await page.waitForFunction(()=>{
    const side=window.__touge.world.sides
    return side.approach.worker&&side.approach.next.size&&side.approach.jobs.size===0
  })
  // Exercise the rendering window in isolation. The ordinary driver and
  // collision integration are covered separately by journey and impacts.
  const result=await page.evaluate(()=>{
    const sides=window.__touge.world.sides,prep=sides.approach
    const slots=[...prep.next.values()]
    const trees=[...sides.trees.sections.values()]
    const warmed=trees.some(p=>p.pending.some((job,i)=>!(p.active&(1<<i))&&job?.value?.[0].pos.length))
    const prebuilt=slots.every(r=>r.value.ground.pos.length&&r.value.rail.indices.length)
    const shown=[]
    const take=prep.take.bind(prep)
    prep.take=s=>{
      const section=take(s)
      shown.push({s,section})
      return section
    }
    const update=s=>sides.update(s,false,true)
    update(-1)
    const left=new Map(sides.sections)
    update(1)
    update(-2)
    const retained=[...left].every(([i,group])=>sides.sections.get(i)===group)
    const first=shown.find(p=>p.section?.ground.pos.length)
    if(!first)return {warmed,prebuilt,retained}
    const start=first.s
    const reference=first.section
    const span=()=>sides.sections.get(start/100)?.children[0].geometry
    const sameBuffer=span()?.attributes.position.array.buffer===reference.ground.pos.buffer
    prep.dispose()
    update(start+4700)
    const evicted=!span()
    update(start)
    const current=span()
    const equal=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i])
    const sameData=equal(current.attributes.position.array,reference.ground.pos)&&
      equal(current.index.array,reference.ground.indices)&&equal(current.attributes.tint.array,reference.ground.shade)
    return {warmed,prebuilt,retained,sameBuffer,evicted,sameData}
  })
  assert.deepEqual(result,{warmed:true,prebuilt:true,retained:true,sameBuffer:true,evicted:true,sameData:true})
  console.log('Forward/reverse warm-up, vegetation, seam, eviction, synchronous fallback and geometry parity passed')
})

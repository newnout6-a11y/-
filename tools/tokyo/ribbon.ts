/** Export just the road centreline and shoulder widths used by the terrain bake. */
import { mkdir,writeFile } from 'node:fs/promises'
import { ribbon } from '../../src/tokyo/hakone'
import { roadEdge,tunnel,rollingBridge,sights } from '../../src/tokyo/tour'
const at=new URL('../../output/reboot/temp/terrain/',import.meta.url)
await mkdir(at,{recursive:true})
const samples=ribbon.map((p,s)=>[p.x,p.z,p.y,p.heading,roadEdge(s,-1),roadEdge(s,1)])
await writeFile(new URL('ribbon.json',at),JSON.stringify({samples,tunnel,rollingBridge,sights}))

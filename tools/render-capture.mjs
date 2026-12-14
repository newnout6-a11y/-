// Convert the timestamped Chrome stream to constant-rate video by sampling
// the nearest captured frame. No game time scaling or synthesized frames.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {readFile,mkdir} from 'node:fs/promises'
import {join,dirname} from 'node:path'
const source=process.argv[2]||'output/v2/capture'
const output=process.argv[3]||'output/LIVEN-2.0.mp4'
const frames=JSON.parse(await readFile(join(source,'frames.json'),'utf8'))
const {summary:{audio}}=JSON.parse(await readFile(join(source,'keys.json'),'utf8'))
const fps=30
const offset=audio.start-frames[0].t
const duration=frames.at(-1).t-frames[0].t
if(!(offset>=0&&offset<10&&duration>0))throw Error('Check capture timestamps')
const factor=audio.sound/(audio.end-audio.start)
if(Math.abs(factor-1)>.05)throw Error('Check audio timing')
await mkdir(dirname(output),{recursive:true})
const ffmpeg=process.env.FFMPEG||'ffmpeg'
const encoder=spawn(ffmpeg,['-v','warning','-y','-f','image2pipe','-c:v','mjpeg','-framerate',String(fps),'-i','pipe:0','-i',join(source,'engine.webm'),'-map','0:v','-map','1:a','-c:v','libx264','-threads','4','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-crf','17','-preset','fast','-af','atempo='+factor+',adelay='+Math.round(offset*1000)+':all=1,apad','-c:a','aac','-b:a','160k','-movflags','+faststart','-t',duration.toFixed(4),output],{windowsHide:true,stdio:['pipe','inherit','inherit']})
const finished=once(encoder,'exit')
let i=0,used=0,last=-1,pixels
for(let n=0;n<Math.ceil(duration*fps);n++){
   const at=frames[0].t+n/fps
   while(i+1<frames.length&&Math.abs(frames[i+1].t-at)<=Math.abs(frames[i].t-at))i++
   if(i!==last){
     pixels=await readFile(join(source,'frames',String(frames[i].n).padStart(5,'0')+'.jpg'))
     last=i;used++
   }
   if(!encoder.stdin.write(pixels))await once(encoder.stdin,'drain')
}
encoder.stdin.end()
const [code]=await finished
if(code)throw Error('ffmpeg failed with code '+code)
console.log({output,fps,duration,offset,factor,used})

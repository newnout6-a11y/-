/** Build the Unity Web renderer when its inputs change. The web shell and
 * assets can then be iterated independently, with no second Editor running. */
import {readFileSync,existsSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve,relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'

const root=fileURLToPath(new URL('../../',import.meta.url))
const project=resolve(root,'src/tokyo-unity')
const work=resolve(root,'output/reboot')
const player=resolve(work,'Player')
const marker=resolve(player,'renderer.sha256')
const log=resolve(work,'temp','unity-player.log')
const files=['data','framework.js','loader.js','wasm'].map(ext=>resolve(player,'Build/Player.'+ext))
const version=readFileSync(resolve(project,'ProjectSettings/ProjectVersion.txt'),'utf8').match(/m_EditorVersion: (\S+)/)[1]
const readTree=(dir,include)=>readdirSync(dir,{withFileTypes:true,recursive:true})
  .filter(t=>t.isFile()&&include.test(t.name)&&!t.parentPath.includes('SharedShaders'))
  .map(t=>resolve(t.parentPath,t.name))

function signature(){
  const config=[...readTree(resolve(project,'Assets'),/\.(cs|cginc|jslib|unity)$/),
    ...readTree(resolve(project,'Packages'),/\.json$/),
    ...readTree(resolve(project,'ProjectSettings'),/\.(txt|asset|json)$/),
    ...readTree(resolve(root,'src/tokyo/graphics'),/\.glsl$/),
    resolve(root,'tools/tokyo/shaders.mjs')]
  const digest=createHash('sha256').update(process.env.TOUGE_PREVIEW==='1'?'preview':'release')
  for(const f of config.sort())digest.update(relative(root,f)).update(readFileSync(f))
  return digest.digest('hex')
}
function valid(){
  if(!files.every(f=>existsSync(f)&&readFileSync(f).length>128))return false
  const wasm=readFileSync(files[3])
  return wasm.readUInt32LE(0)===0x6d736100
}
async function build(){
  if(process.argv.includes('--if-needed')&&existsSync(marker)&&valid()&&readFileSync(marker,'utf8')===signature()){
    console.log('Unity '+version+' is current.')
    return
  }
  const editor=[process.env.UNITY_EDITOR, resolve(work,'tools/Unity-6000.3/Editor/Unity.exe'),
    resolve(process.env.ProgramFiles||'C:/Program Files','Unity/Hub/Editor',version,'Editor/Unity.exe'),
    '/Applications/Unity/Hub/Editor/'+version+'/Unity.app/Contents/MacOS/Unity',
    resolve(process.env.HOME||'.','Unity/Hub/Editor',version,'Editor/Unity')].find(path=>path&&existsSync(path))
  if(!editor)throw new Error('Set UNITY_EDITOR to the Unity '+version+' executable with WebGL Build Support installed.')
  mkdirSync(resolve(work,'temp'),{recursive:true})
  await import('./shaders.mjs')
  console.log('Building Unity '+version+' · '+log)
  const proc=spawn(editor,['-batchmode','-nographics','-quit','-buildTarget','WebGL','-job-worker-count','3',
    '-projectPath',project,'-executeMethod','Touge.Delivery.Build','-logFile',log],{cwd:root,windowsHide:true,stdio:'ignore'})
  const code=await new Promise((ok,fail)=>{proc.once('error',fail);proc.once('close',ok)})
  const report=existsSync(log)?readFileSync(log,'utf8'):''
  const summary=report.match(/^TOUGE_PLAYER_OK .+$/m)
  if(code!==0||!summary||!report.includes('TOUGE_SHADERS_OK')||!valid()){
    const errors=report.split(/\r?\n/).filter(line=>/error|exception|failed/i.test(line))
    console.error(errors.slice(-18).join('\n'))
    throw new Error('Unity build failed ('+code+'). See '+log)
  }
  writeFileSync(marker,signature())
  console.log(summary[0])
}
await build()

import { defineConfig } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { resolve,relative,isAbsolute } from 'node:path'
import sources from '../../art/tokyo/sources.json' with {type:'json'}
import recordings from '../../src/tokyo/media/sound/recordings.json' with {type:'json'}
import {mark} from '../../src/tokyo/icons.ts'
import {physics} from './physics.ts'

const models=Object.entries(sources).filter(([n])=>n!=='skyline').map(([,s])=>
  [s.title+' by '+s.author,s.source].join('\n')).join('\n\n')
const licenses=['third-party-three','rapier','meshoptimizer','unbounded','golos-text','roboto-condensed','noto-sans-jp']
  .map(id=>id+'\n'+readFileSync(resolve('licenses',id+'.txt'),'utf8')).join('\n\n')
const attribution=[
  'TOUGE — Driving in Japan / TOUGE — За рулём в Японии',
  'Vehicle models under Creative Commons Attribution 4.0 International',
  'https://creativecommons.org/licenses/by/4.0/',
  'Adaptations include mesh reduction, surface and scale changes, wheels, lighting and baked occlusion.',
  models,
  'Ferrari source and attribution: https://github.com/mrdoob/three.js/issues/23089#issuecomment-1001258942',
  'Real-time rigid body contacts: Rapier 3D (Apache-2.0).',
  'Timber fracture geometry and impact samples generated with Physika 0.2.1, https://github.com/voyager-so/physika',
  'Environment maps and asphalt from Poly Haven, CC0',
  'asphalt_02 by Rob Tuytel; shanghai_bund and modern_buildings_night by Greg Zaal',
  'industrial_sunset_02_puresky by Sergej Majboroda and Jarod Guest',
  'belfast_sunset_puresky by Dimitrios Savva, Greg Zaal and Jarod Guest',
  'kloofendal_48d_partly_cloudy_puresky by Greg Zaal and Jarod Guest',
  'Road panel lettering uses Noto Sans JP, SIL Open Font License 1.1.',
  'Field recordings. Excerpts filtered, edited and looped. CC0 1.0 https://creativecommons.org/publicdomain/zero/1.0/',
  ...recordings.credits,
  'Brand names are descriptive. The game is independent of the vehicle manufacturers.',
  licenses
].join('\n\n')
const playerDir=resolve('output/reboot/Player/Build')
export default defineConfig(({command,mode})=>{
 const unity=command==='build'&&mode!=='reference'
 if(unity&&!existsSync(resolve(playerDir,'Player.wasm')))throw new Error('Build the Unity player with npm run unity:player first')
 const outDir=resolve(process.env.TOUGE_OUTPUT||(unity?'output/reboot/yandex':'output/reboot/reference'))
 const target=relative(resolve('output/reboot'),outDir)
 if(!target||target.startsWith('..')||isAbsolute(target)||/^(Player|tools|temp)([\\/]|$)/i.test(target)){
   throw new Error('Choose a separate game output directory inside output/reboot')
 }
 return {
  define:{'import.meta.env.VITE_UNITY':JSON.stringify(unity?'1':'0')},
  root:resolve('src/tokyo'),
  publicDir:false,
  appType:'mpa',
  base:'./',
  build:{outDir,emptyOutDir:true,assetsInlineLimit:0,
    rollupOptions:{output:{assetFileNames:asset=>asset.names[0]?.endsWith('.bin')?'assets/[name]-[hash].data':'assets/[name]-[hash][extname]'}},
    chunkSizeWarningLimit:1100,target:'es2022'},
  plugins:[physics,{name:'tokyo-notices',
  transformIndexHtml:{order:'pre',handler(html){return html.replace('<!--touge-mark-->',mark)}},
  generateBundle(){
    this.emitFile({type:'asset',fileName:'credits.txt',source:attribution})
    if(unity)for(const ext of ['loader.js','framework.js','wasm','data']){
      const file='Player.'+ext
      this.emitFile({type:'asset',fileName:'assets/'+file,source:readFileSync(resolve(playerDir,file))})
    }
  }}],
 }
})

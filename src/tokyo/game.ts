import { cars,fleet,stock,type CarId } from './cars'
import { Course,courses,damp,clamp,smooth,trialLength,type Route } from './course'
import type { Drive } from './drive'
import {gridOffset} from './hakone'
import {beginLoading,startup,allRequested,endLoading} from './loading'
import {canStart,itinerary,openGuide,stopPosition,type Departure} from './navigation'
import {sights,type Sight} from './tour'
import { Garage } from './profile'
import { initialize,Platform } from './platform'
import { Input } from './input'
import { LookAround,firstPhoto,driftPhoto,adjustPhoto } from './lens'
import { Sound } from './sound'
import { ClipPlayer } from './clip'
import { allowOtherAudio,channels,type Channel } from './acoustics'
import { HUD,markup,type Screen,type Stats } from './view'
import { Stage,parked,type Shot,type Presentation } from './graphics/stage'
import type { Action } from './graphics/action'
import './styles.css'
import './tour.css'
import './guide.css'

const tracks=new Map<Route,Course>()
function course(route:Route){
  if(!tracks.has(route))tracks.set(route,new Course(route))
  return tracks.get(route)!
}
const ui=document.getElementById('ui')!
const canvas=document.getElementById('game') as HTMLCanvasElement
const loadStore=()=>{try{return window.localStorage}catch{return undefined}}
const quality=[.68,1,1.17]
export class Game {
  private garage=new Garage(loadStore())
  private p=this.garage.data
  private audio=new Sound()
  private input:Input
  private clip:ClipPlayer
  private platform:Platform
  private stage!:Presentation
  private simulation!:typeof import('./drive')
  private action!:Action
  private shot!:Shot
  private state:Stats
  private drive?:Drive
  private mapFromDrive=false
  private photoFromDrive=false
  private alternateAngle=false
  private savingPhoto=false
  private elapsed=0
  private acc=0
  private last=0
  private entry=0
  private hud?:HUD
  private orbit=0
  private look=new LookAround()
  private previous:Screen='menu'
  private switching=false
  private notice=0
  private seq=0
  private currentEvent?:object
  private lost=false
  private hidePaused=false
  private clockStarted=false
  private requested=''
  constructor(){
    this.clip=new ClipPlayer(()=>this.resume(),()=>{
      this.pause()
      this.message(this.state.lang==='ru'?'Не удалось открыть видео. Попробуй MP4 или WebM.':'Unable to play video. Try MP4 or WebM.')
    })
    this.input=new Input(key=>this.key(key),(dx,dy,zoom)=>{
      if(this.state.screen==='garage'||this.state.screen==='menu')this.orbit+=dx
      if(this.state.screen==='photo'&&this.shot.photo){
        this.shot.photo=adjustPhoto(this.shot.photo,dx,dy,zoom)
        this.requested='photo'
      }
      if(this.state.screen==='drive'&&!this.switching){
        if(this.p.prefs.view===2)this.p.prefs.view=0
        this.look.turn(dx,dy,zoom)
      }
    })
    this.state={screen:'loading',profile:this.p,car:this.p.selected,lang:'ru',touch:this.input.touch,guide:openGuide(),
      trial:false,persisted:this.garage.persisted,canWatch:false,adBusy:false,message:''}
    this.platform=new Platform(()=>this.suspend(),()=>this.restore())
    ui.addEventListener('click',event=>{
      const node=(event.target as Element).closest<HTMLButtonElement>('button[data-act]')
      if(!node)return
      const key=node.dataset.act!
      node.blur()
      this.handle(key)
    })
    ui.addEventListener('input',event=>{
      const slider=event.target
      if(!(slider instanceof HTMLInputElement))return
      const key=slider.dataset.channel as Channel
      if(!channels.includes(key))return
      const value=clamp(slider.valueAsNumber,0,100)
      this.p.prefs[key]=value/100
      slider.style.setProperty('--level',value+'%')
      slider.closest('label')!.querySelector('output')!.textContent=value+'%'
      this.audio.unlock()
      this.sound()
    })
    ui.addEventListener('change',()=>this.garage.save())
    window.addEventListener('resize',()=>{
      this.stage?.resize()
      if(this.state.screen==='photo')this.requested='photo'
    })
    window.addEventListener('pagehide',()=>this.suspend())
    window.addEventListener('pageshow',()=>this.restore())
    window.addEventListener('blur',()=>{this.input.clear();if(this.state.screen==='drive')this.pause()})
    document.addEventListener('visibilitychange',()=>document.hidden?this.suspend():this.restore())
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();this.lost=true;this.suspend()
    })
    canvas.addEventListener('webglcontextrestored',()=>{
      this.lost=false;this.stage.resize();this.restore()
    })
  }
  async boot(){
    allowOtherAudio(navigator)
    beginLoading()
    document.body.dataset.view='loading'
    this.state.lang=localStorageLanguage()??this.state.lang
    try{
      const setup=initialize(this.platform)
      this.stage=import.meta.env.VITE_UNITY==='1'?new (await import('./graphics/unity')).UnityStage(canvas):new Stage(canvas)
      this.stage.setQuality(quality[this.p.prefs.quality])
      const physics=startup(import('./drive'))
      const ready=Promise.all([physics,setup,startup(this.stage.ready()),startup(this.load(this.p.route,this.p.selected))])
      allRequested()
      this.simulation=(await ready)[0]
      this.stage.draw(0,this.shot)
      await this.stage.present()
      const preferred=localStorageLanguage()
      this.state.lang=preferred??this.platform.lang
      this.state.canWatch=this.platform.rewarded
      this.applyLanguage()
      this.show('menu')
      endLoading(true)
      this.loop(performance.now())
      this.clockStarted=true
      requestAnimationFrame(()=>this.platform.ready())
      void this.action.prepare().catch(()=>{})
    }catch(e){endLoading(false);this.failure(e)}
  }
  private applyLanguage(){
    const lang=this.state.lang
    document.documentElement.lang=lang
    document.title=lang==='ru'?'TOUGE — За рулём в Японии':'TOUGE — Driving in Japan'
  }
  private sound(){
    const p=this.p.prefs
    this.audio.set(p,this.platform.blocked||document.hidden||this.lost||this.state.screen==='pause'||this.state.screen==='photo'||
      this.state.screen==='routes'&&!!this.drive||
      (this.state.screen==='options'||this.state.screen==='controls'||this.state.screen==='credits')&&this.previous==='pause')
  }
  private suspend(){
    this.deposit(true)
    this.input.clear()
    if(this.state.screen==='drive'){
      this.hidePaused=true
      this.pause()
    }
    this.audio.set(this.p.prefs,true)
    this.last=0
  }
  private restore(){
    if(this.platform.blocked||document.hidden||this.lost)return
    this.last=0
    if(this.hidePaused&&this.state.screen==='pause')this.hidePaused=false
    this.sound()
  }
  private show(screen:Screen){
    if(screen==='menu'||screen==='garage'||screen==='error')this.clip.release()
    this.clip.visible(screen==='drive'&&!document.hidden&&!this.platform.blocked&&!this.lost,this.state.lang)
    this.state.clip=this.clip.loaded
    this.state.screen=screen
    this.state.touch=this.input.touch
    this.state.persisted=this.garage.persisted
    this.hud=undefined
    document.body.dataset.view=screen
    ui.innerHTML=markup(this.state)
    if(screen==='drive'&&this.drive){
      this.hud=new HUD(ui,this.state.lang,this.p.longestDrift<25&&this.p.records.pass.drift<50)
      this.hud.update(this.drive,this.state.trial,this.entry,this.state.touch)
    }
    this.sound()
    this.platform.gameplay(screen==='drive'&&this.entry<=0)
  }
  private message(txt:string){
    clearTimeout(this.notice)
    this.state.message=txt
    this.show(this.state.screen)
    this.notice=window.setTimeout(()=>{
      this.state.message=''
      ui.querySelector('.toast')?.remove()
    },2800)
  }
  private async load(route:Route,id:CarId){
    const same=this.stage.world?.course.id===route
    const look=this.p.livery[id]??stock(id)
    if(same)await this.stage.world.select(id,look)
    else{
      const [done,{Action}]=await Promise.all([this.stage.load(course(route),id,look),import('./graphics/action')])
      if(!done)return
      this.action?.dispose()
      this.action=new Action(this.stage.world)
    }
    this.shot=parked(course(route))
    this.shot.headlights=this.p.prefs.lights
  }
  private failure(e:unknown){
    this.switching=false
    this.state.message=this.state.lang==='ru'?'Проверь соединение и поддержку WebGL 2.':'Check your connection and WebGL 2 support.'
    console.error('Tokyo',e)
    this.show('error')
  }
  private deposit(flush=false){
    if(!this.drive)return
    const earned=this.garage.deposit(this.drive,this.state.trial,flush)
    if(earned)this.hud?.income(earned.amount,earned.stop,earned.drift,earned.record)
  }
  private async park(screen:'garage'|'menu',car=this.p.selected){
    this.switching=true
    const was=this.state.screen
    this.platform.gameplay(false)
    this.input.clear()
    this.entry=0
    this.acc=0
    this.orbit=0
    this.state.confirm=false
    this.state.message=''
    const token=++this.seq
    this.deposit(true)
    this.state.trial=false
    this.drive?.dispose()
    this.drive=undefined
    const route=screen==='garage'?'pass':this.p.route
    if(route!==this.stage.world.course.id&&was!=='loading')this.show('loading')
    await this.load(route,car)
    if(token!==this.seq)return
    this.state.car=car
    this.shot=parked(course(route),screen==='garage')
    this.switching=false
    this.show(screen)
    void this.action.prepare().catch(()=>{})
  }
  private async cycle(dir:number){
    const i=fleet.indexOf(this.state.car)
    const id=fleet[(i+dir+fleet.length)%fleet.length]
    const where=this.state.screen==='garage'?'garage':'menu'
    await this.park(where,id)
    if(where==='menu')this.garage.select(id)
  }
  private async race(start?:Departure,destination?:Sight){
    const trial=!this.p.owned.includes(this.state.car)
    const id=this.state.car
    this.switching=true
    this.state.message=''
    this.input.clear()
    this.deposit(true)
    this.state.trial=trial
    if(!trial)this.garage.select(id)
    this.state.prize=undefined;this.state.result=undefined
    const track=course(this.p.route)
    const drive=new this.simulation.Drive(track,id,45+this.p.records[track.id].starts%29,this.p.tour)
    drive.motion.assisted=this.p.prefs.assist
    if(drive.free){
      if(start)drive.moveTo(start.s,start.x,start.yaw)
      if(!trial)drive.destination=destination
    }
    const delay=window.setTimeout(()=>{if(this.switching)this.show('loading')},220)
    try{
      if(this.stage.world.hero.id!==id||this.stage.world.course!==track)await this.load(track.id,id)
      await this.action.prepare(drive.vehicles)
    }catch(error){
      drive.dispose()
      throw error
    }finally{window.clearTimeout(delay)}
    this.drive?.dispose()
    this.drive=drive
    this.acc=0
    this.currentEvent=undefined
    this.entry=start&&(start.s!==0||start.yaw!==0)?0:1.13
    this.orbit=0
    this.look.reset(track.id==='pass'&&this.entry>0&&this.p.prefs.view===0?.32:0)
    this.shot=parked(track)
    this.garage.start(track.id,trial,this.p.tour)
    if(!this.p.tour)this.audio.ui('go')
    this.switching=false
    this.show('drive')
    if(this.platform.blocked||document.hidden||this.lost)this.pause()
    this.last=0
  }
  private pause(){
    if(this.state.screen!=='drive')return
    this.deposit(true)
    this.input.clear()
    this.show('pause')
  }
  private resume(){
    if(this.state.screen!=='pause'||this.platform.blocked||document.hidden)return
    this.last=0
    this.input.clear()
    this.show('drive')
  }
  private composePhoto(swap=false){
    const d=this.drive!
    this.alternateAngle=swap&&!this.alternateAngle
    const scenic=d.stopped?!this.alternateAngle:this.alternateAngle
    this.shot.photo=scenic?firstPhoto(d.course,d.distance,d.offset,d.yaw):
      driftPhoto(d.yaw,d.motion.travelYaw,this.shot.orbit)
    this.requested='photo'
  }
  private enterPhoto(){
    if(!this.drive)return
    this.photoFromDrive=this.state.screen==='drive'
    this.pause()
    this.input.clear()
    this.composePhoto()
    this.show('photo')
  }
  private leavePhoto(){
    this.shot.photo=undefined
    this.input.clear()
    this.requested='back'
    this.show('pause')
    if(this.photoFromDrive)this.resume()
  }
  private async takePhoto(){
    if(this.savingPhoto)return
    this.savingPhoto=true
    const session=this.drive
    const print=ui.querySelector<HTMLButtonElement>('[data-act="shutter"]')!
    print.disabled=true
    try{
      const blob=await this.stage.photograph()
      if(this.state.screen!=='photo'||!print.isConnected||session!==this.drive)return
      const a=document.createElement('a')
      const url=URL.createObjectURL(blob)
      const q=this.shot
      a.href=url
      a.download='TOUGE-'+this.state.car+'-'+Math.round(q.distance)+'m-'+Date.now()+'.jpg'
      window.setTimeout(()=>URL.revokeObjectURL(url),30000)
      a.click()
      this.p.photos++
      this.garage.save()
      print.animate([{filter:'brightness(2)'},{filter:'none'}],{duration:370})
    }catch{
      if(print.isConnected)this.message(this.state.lang==='ru'?'Не удалось сохранить кадр':'Could not save photo')
    }finally{
      this.savingPhoto=false
      print.disabled=false
    }
  }
  private guide(events=false){
    if(this.drive&&(!this.drive.free||this.state.trial))return
    this.mapFromDrive=this.state.screen==='drive'
    if(this.mapFromDrive)this.pause()
    this.state.guide=openGuide(this.drive,events||!this.p.tour)
    this.show('routes')
  }
  private leaveGuide(){
    if(!this.drive)return this.park('menu',this.state.car)
    this.show('pause')
    if(this.mapFromDrive)this.resume()
  }
  private async headOut(navigateOnly:boolean){
    const g=this.state.guide
    const stop=sights[g.index],here=g.position
    const startHere=canStart(stop,this.p.visited)&&!navigateOnly&&g.target!==stop
    const destination=startHere?undefined:stop
    const start=startHere&&stop.id!=='pass'?stopPosition(stop):itinerary(stop,here).departure
    if(here&&this.drive){
      if(startHere){
        const spot=stopPosition(stop)
        this.drive.moveTo(spot.s,spot.x,spot.yaw)
        this.entry=0
        this.acc=0
      }
      this.drive.destination=destination
      this.show('pause')
      this.resume()
      return
    }
    this.p.tour=true
    this.p.route='pass'
    this.garage.save()
    await this.race(start,destination)
  }
  private complete(){
    const d=this.drive!
    if(this.state.screen!=='drive')return
    this.platform.gameplay(false)
    this.input.clear()
    if(this.state.trial){
      this.show('trial')
    }else{
      this.state.result=d.done!
      this.state.prize=this.garage.settle(d.done!)
      this.show('result')
    }
    this.audio.ui('reward')
  }
  private key(key:string){
    const screen=this.state.screen
    if(this.platform.blocked||this.switching)return
    if(screen==='photo'){
      if(key==='KeyZ'||key==='Escape'||key==='KeyP')return this.handle('back')
      if(key==='Enter')return this.handle('shutter')
      if(key==='KeyC')return this.handle('compose')
      if(key==='KeyR')return this.handle('reset-photo')
      if(key==='Equal'||key==='NumpadAdd')return this.handle('closer')
      if(key==='Minus'||key==='NumpadSubtract')return this.handle('wider')
      return
    }
    if(key==='KeyZ'&&(screen==='pause'||screen==='drive'))return this.handle('photo')
    if(key==='KeyM')return this.handle('sound')
    if(key==='Escape'||key==='KeyP'){
      if(screen==='drive')this.handle('pause')
      else if(screen==='pause')this.handle('resume')
      else if(screen!=='menu')this.handle('back')
      return
    }
    if(screen==='drive'){
      if(key==='KeyV')this.handle(this.clip.loaded?'clip-pause':'clip')
      if(key==='KeyN')this.handle('routes')
      if(key==='KeyF')this.handle('cruise')
      if(key==='Equal'||key==='NumpadAdd')this.handle('faster')
      if(key==='Minus'||key==='NumpadSubtract')this.handle('slower')
      if(key==='KeyX')this.handle('recover')
      if(key==='KeyT')this.handle('minimal')
      if(key==='KeyC')this.handle('camera')
      if(key==='KeyL')this.handle('lights')
      if(key==='KeyR')this.handle('retry')
      if(key==='KeyH')this.audio.ui('horn')
    }else if(screen==='pause'&&key==='KeyV')this.handle('clip')
    else if(screen==='routes'&&!this.state.guide.events){
      if(key==='ArrowRight'||key==='KeyD')this.handle('guide-next')
      if(key==='ArrowLeft'||key==='KeyA')this.handle('guide-prev')
      if(key==='Enter')this.handle('waypoint')
      if(key==='KeyN')this.handle('back')
    }else if(screen==='menu'||screen==='garage'){
      if(screen==='menu'&&key==='KeyN')this.handle('atlas')
      if(key==='ArrowRight'||key==='KeyD')this.handle('next')
      if(key==='ArrowLeft'||key==='KeyA')this.handle('prev')
      if(key==='Enter')this.handle(screen==='garage'&&this.p.owned.includes(this.state.car)?'select':'play')
    }else if(key==='Enter'&&(screen==='result'||screen==='pause'))this.handle(screen==='pause'?'resume':'retry')
  }
  private handle(action:string){
    if(this.platform.blocked||this.switching||this.state.adBusy)return
    if(action!=='sound'){
      this.audio.unlock()
      if(this.state.screen!=='drive')this.audio.ui()
    }
    this.requested=action
    void this.click(action).catch(e=>this.failure(e))
  }
  private async click(action:string){
    const p=this.p, prefs=p.prefs, s=this.state, mode=s.screen,id=s.car
    const ru=s.lang==='ru'
    if(action!=='purchase')s.confirm=false
    if(action==='retry-load'){
      if(!this.clockStarted){location.reload();return}
      return this.park('menu')
    }
    if(action==='home')return this.park('menu')
    if(action==='garage'||action==='trial-garage'||action==='target'){
      if(action==='garage'&&mode==='garage')return
      return this.park('garage',action==='target'?p.goal:id)
    }
    if(action==='prev'||action==='next')return this.cycle(action==='prev'?-1:1)
    if(action==='routes')return this.guide(mode==='menu')
    if(action==='atlas'&&mode==='menu')return this.guide()
    if(mode==='routes'){
      const g=s.guide
      if(action==='back')return this.leaveGuide()
      if(action==='guide-events'||action==='guide-tour'){
        g.events=!g.position&&action==='guide-events'
        this.show('routes')
        return
      }
      if(action.startsWith('stop-')||action==='guide-next'||action==='guide-prev'){
        const next=action.startsWith('stop-')?Number(action.slice(5)):
          (g.index+sights.length+(action==='guide-next'?1:-1))%sights.length
        if(sights[next]&&next!==g.index){
          g.index=next
          this.show('routes')
        }
        return
      }
      if(action==='waypoint'||action==='navigate')return this.headOut(action==='navigate')
      if(action==='cancel-nav'&&this.drive){
        this.drive.destination=undefined
        return this.leaveGuide()
      }
    }
    if(action==='select'){this.garage.select(id);return this.park('menu',id)}
    if(mode==='menu'&&(action==='free'||action==='drift')){
      p.route='pass'
      p.tour=action==='free'
      this.garage.save()
      return this.race()
    }
    if(action.startsWith('map-')){
      const selected=action.slice(4) as Route
      if(!this.drive&&Object.hasOwn(courses,selected)){
        p.tour=false
        p.route=selected
        this.garage.save()
        return this.park('menu',id)
      }
    }
    if(action==='goal'){
      this.garage.chooseGoal(id)
      this.message(ru?'Цель — '+cars[id].make+' '+cars[id].model:'Goal set · '+cars[id].model)
      return
    }
    if(action==='purchase'){
      if(!s.confirm){s.confirm=true;this.show('garage');return}
      if(this.garage.purchase(id)){
        s.confirm=false
        this.audio.ui('reward')
        this.message(ru?'Машина в твоём гараже':'Added to your garage')
      }
      return
    }
    if(action==='play'||action==='retry'||action==='earn'){
      if(action==='earn'){this.garage.chooseGoal(id);s.car=p.selected}
      return this.race()
    }
    if(action==='pause')return this.pause()
    if(action==='resume')return this.resume()
    if(action==='photo'&&(mode==='drive'||mode==='pause'))return this.enterPhoto()
    if(mode==='photo'){
      if(action==='back')return this.leavePhoto()
      if(action==='shutter')return this.takePhoto()
      if(action==='compose'||action==='reset-photo')return this.composePhoto(action==='compose')
      if(action==='closer'||action==='wider')this.shot.photo=adjustPhoto(this.shot.photo!,0,0,action==='closer'?-1:1)
      return
    }
    if(action==='clip'&&(mode==='drive'||mode==='pause')){
      this.pause()
      this.clip.choose(p.tour)
      return
    }
    if(action==='clip-pause'&&mode==='drive')return this.clip.toggle()
    if(action==='settings'){
      this.previous=mode
      this.show('options');return
    }
    if(action==='credits'||action==='controls')return this.show(action)
    if(action==='back'){
      if(mode==='credits'||mode==='controls')return this.show('options')
      if(mode==='options'&&this.previous==='pause')return this.show('pause')
      return this.park('menu',mode==='options'?id:p.selected)
    }
    if(action==='video'&&mode==='result'&&s.prize&&!s.prize.extra){
      const prize=s.prize
      s.adBusy=true
      this.show('result')
      const ok=this.platform.watch(()=>this.garage.double(prize),outcome=>{
        s.adBusy=false
        if(outcome==='paid'){this.audio.ui('reward');this.show('result')}
        else this.message(outcome==='skipped'?
          ru?'Видео закрыто. Основная награда сохранена.':'Video closed. Base reward saved.':
          ru?'Видео недоступно. Основная награда сохранена.':'Video unavailable. Base reward saved.')
      })
      if(!ok){s.adBusy=false;this.show('result')}
      return
    }
    if(mode==='garage' && p.owned.includes(id)){
      const look={...p.livery[id]}
      if(action.startsWith('paint-'))look.paint=Number(action.split('-')[1])
      if(action.startsWith('rim-'))look.rim=Number(action.split('-')[1])
      if(action==='spokes')look.spokes=!look.spokes
      if(action==='satin')look.satin=!look.satin
      if(action==='spokes'||action==='satin'||action.includes('-')){
        this.switching=true
        await this.stage.world.hero.finish(look)
        this.garage.customize(id,look)
        this.switching=false
        this.show('garage')
        return
      }
    }
    if(action==='sound'){
      prefs.sound=!prefs.sound
      if(prefs.sound)this.audio.unlock()
      if(mode==='drive')this.hud?.sound(prefs.sound)
    }
    if(action==='dawn'){
      prefs.dawn=!prefs.dawn
      this.shot.dawn=prefs.dawn
    }
    if(action==='assist'){
      prefs.assist=!prefs.assist
      if(this.drive)this.drive.motion.assisted=prefs.assist
    }
    if(action==='cruise'&&this.drive?.free){this.drive.motion.toggleCruise();return}
    if(action==='faster'||action==='slower'){
      this.drive?.motion.changeCruise(action==='faster'?1:-1)
      return
    }
    if(action==='recover'&&this.drive){
      this.input.clear()
      this.look.reset()
      this.drive.recover()
      this.acc=0
      if(mode==='pause')this.resume()
      return
    }
    if(action==='minimal'){
      prefs.minimal=!prefs.minimal
      if(mode==='drive')ui.querySelector('.hud')?.classList.toggle('minimal',prefs.minimal)
    }
    if(action==='camera'){
      this.look.reset()
      prefs.view=(prefs.view+1)%3
    }
    if(action==='lights')prefs.lights=!prefs.lights
    if(action==='quality'){
      prefs.quality=(prefs.quality+1)%3
      this.stage.setQuality(quality[prefs.quality])
    }
    if(action==='lang'){
      s.lang=ru?'en':'ru'
      try{localStorage.setItem('tokyo.lang',s.lang)}catch{/* Optional preference. */}
      this.applyLanguage()
    }
    this.garage.save()
    this.sound()
    if(mode!=='drive')this.show(mode)
  }
  private step(delta:number){
    const {state:s,shot,drive:d}=this
    const input=this.input.read(d?.free,delta)
    if(s.touch!==this.input.touch&&(s.screen==='drive'||s.screen==='pause'))this.show(s.screen)
    if(this.entry>0){
      this.entry=Math.max(0,this.entry-delta)
      if(this.entry===0)this.platform.gameplay(true)
    }
    if(this.entry===0&&d&&s.screen==='drive'){
      const {dt}=this.simulation
      this.acc+=delta
      while(this.acc>=dt){
        d.tick(input)
        this.input.consumed()
        this.acc-=dt
        if(d.done||s.trial&&d.odometer>=trialLength){this.complete();break}
      }
      this.deposit()
      const e=d.events.at(-1)
      if(e&&this.currentEvent!==e){
        this.currentEvent=e
        if(e.key==='hit'||e.key==='rail'||e.key==='break')this.audio.ui('hit',d.impact)
        if(e.key==='cone'||e.key==='marker')this.audio.ui(e.key,d.impact)
        if(e.key==='close'||e.key==='pass')this.audio.ui('near')
        if(e.key==='gate'||e.key==='drift')this.audio.ui('gate')
        if(e.key==='boost')this.audio.ui('boost')
      }
    }
    if(d){
      shot.showroom=clamp(this.entry/1.13,0,1)
      shot.distance=d.distance
      const park=d.course.id==='pass'?gridOffset:0
      shot.place=d.course.at(d.distance,d.offset+(park-d.offset)*smooth(shot.showroom))
      shot.yaw=d.yaw
      shot.free=d.free
      shot.follow=d.motion.travelYaw
      shot.pose=d.pose
      shot.speed=d.speed
      shot.boost=d.boost
      shot.impact=d.impact
      shot.view=this.input.rear?3:this.p.prefs.view
      this.look.update(delta,d.speed,this.input.dragging)
      shot.orbit=this.look.yaw*smooth(1-shot.showroom*2.1)
      shot.tilt=this.look.tilt
      shot.zoom=this.look.zoom
      this.hud?.update(d,s.trial,this.entry,s.touch)
    }else{
      if(s.screen==='menu'&&Math.abs(this.orbit)>.06)this.orbit=damp(this.orbit,0,.61,delta)
      shot.orbit=damp(shot.orbit,this.orbit,12,delta)
      shot.pose.steer=-.065
    }
    shot.headlights=this.p.prefs.lights
    shot.dawn=this.p.prefs.dawn
    this.action.update(this.elapsed,d)
    this.audio.update(s.car,d,this.stage.world.course.id,shot.garage)
  }
  private loop=(now:number)=>{
    const delta=this.last?clamp((now-this.last)*.001,0,.116):0
    this.last=now
    const frozen=['pause','photo','result','trial','credits','controls','options','routes','error'].includes(this.state.screen)
    if(!this.lost&&!document.hidden&&!this.platform.blocked&&this.stage?.world&&this.action){
      if(!frozen&&!this.switching){
        this.elapsed+=delta
        this.step(delta)
        this.stage.draw(this.elapsed,this.shot)
      }else if(!this.switching){
        if(['result','trial','options','controls','credits','routes'].includes(this.state.screen)){
          this.audio.update(this.state.car,undefined,this.stage.world.course.id,this.shot.garage)
        }
        if(this.requested){this.stage.draw(this.elapsed,this.shot);this.requested=''}
      }
    }
    requestAnimationFrame(this.loop)
  }
}
function localStorageLanguage(){
  try{
    const key=localStorage.getItem('tokyo.lang')
    if(key==='ru'||key==='en')return key
  }catch{/* Use the platform locale. */}
}

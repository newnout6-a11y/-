import {clamp} from './course'
import {icon} from './icons'
import type {Language} from './platform'
import './clip.css'

type Drag={id:number;x:number;y:number;left:number;top:number;moved:boolean}

/** A local object URL is the only video source. The clip lives outside
 * the HUD so changing the camera, HUD or language never reloads a file. */
export class ClipPlayer {
  private picker=document.createElement('input')
  private panel=document.createElement('aside')
  private video=document.createElement('video')
  private seek=document.createElement('input')
  private transport=document.createElement('button')
  private audio=document.createElement('button')
  private size=document.createElement('button')
  private close=document.createElement('button')
  private source=''
  private active=false
  private playing=false
  private large=false
  private ru=true
  private timer=0
  private drag?:Drag
  private left=.5
  private top=0
  get loaded(){return !!this.source}
  constructor(afterOpen:()=>void,private warn:()=>void){
    const {panel,video,picker,seek,transport,audio,size,close}=this
    panel.className='clip'
    panel.hidden=true
    video.playsInline=video.loop=true
    video.disableRemotePlayback=true
    video.volume=.72
    picker.type='file'
    picker.accept='video/*,.webm,.mp4,.mov,.m4v'
    picker.hidden=true
    picker.addEventListener('change',()=>{
      const file=picker.files?.[0]
      picker.value=''
      if(!file)return
      this.release()
      this.source=URL.createObjectURL(file)
      video.src=this.source
      this.playing=true
      afterOpen()
    })
    video.addEventListener('loadedmetadata',()=>this.place())
    video.addEventListener('error',()=>{
      if(this.source&&video.error){
        this.release()
        this.warn()
      }
    })
    video.addEventListener('timeupdate',()=>{
      if(video.duration>0&&document.activeElement!==seek)
        seek.value=String(Math.round(1000*video.currentTime/video.duration))
    })
    const bar=document.createElement('div')
    seek.type='range';seek.min='0';seek.max='1000';seek.value='0'
    seek.addEventListener('input',()=>{
      if(Number.isFinite(video.duration))video.currentTime=video.duration*seek.valueAsNumber/1000
    })
    seek.addEventListener('change',()=>seek.blur())
    bar.append(transport,seek,audio,size,close)
    panel.append(video,bar)
    for(const button of [transport,audio,size,close]){
      button.type='button'
      button.addEventListener('click',()=>{button.blur();this.reveal()})
    }
    transport.onclick=()=>this.toggle()
    audio.onclick=()=>{video.muted=!video.muted;this.labels()}
    size.onclick=()=>{this.large=!this.large;this.place();this.labels()}
    close.onclick=()=>this.release()
    video.addEventListener('pointerdown',e=>{
      if(e.button!==0||this.drag)return
      e.preventDefault()
      video.setPointerCapture(e.pointerId)
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:panel.offsetLeft,top:panel.offsetTop,moved:false}
    })
    panel.addEventListener('pointermove',e=>{
      this.reveal()
      const d=this.drag
      if(!d||d.id!==e.pointerId)return
      const dx=e.clientX-d.x,dy=e.clientY-d.y
      d.moved||=Math.abs(dx)+Math.abs(dy)>5
      if(!d.moved)return
      this.left=clamp((d.left+dx-8)/Math.max(1,innerWidth-panel.offsetWidth-16),0,1)
      this.top=clamp((d.top+dy-8)/Math.max(1,innerHeight-panel.offsetHeight-16),0,1)
      this.place()
    })
    video.addEventListener('pointerup',e=>{
      if(e.pointerId!==this.drag?.id)return
      if(!this.drag.moved)this.reveal()
      this.drag=undefined
    })
    video.addEventListener('lostpointercapture',()=>{this.drag=undefined})
    panel.addEventListener('focusin',()=>this.reveal())
    window.addEventListener('resize',()=>this.place())
    document.body.append(panel,picker)
  }
  private labels(){
    const {video,transport,seek,audio,size,close,ru}=this
    const t=(a:string,b:string)=>ru?a:b
    const button=(el:HTMLButtonElement,glyph:Parameters<typeof icon>[0],title:string)=>{
      el.innerHTML=icon(glyph)
      el.title=title
      el.setAttribute('aria-label',title)
    }
    this.panel.setAttribute('aria-label',t('Видео с устройства','Video from device'))
    seek.setAttribute('aria-label',t('Перемотка видео','Seek video'))
    button(transport,this.playing?'pause':'play',this.playing?t('Пауза видео','Pause video'):t('Смотреть','Play video'))
    button(audio,video.muted?'mute':'sound',video.muted?t('Включить звук видео','Unmute video'):t('Выключить звук видео','Mute video'))
    button(size,this.large?'shrink':'expand',this.large?t('Уменьшить','Shrink'):t('Увеличить','Enlarge'))
    button(close,'close',t('Закрыть видео','Close video'))
  }
  private reveal(){
    this.panel.classList.add('reveal')
    clearTimeout(this.timer)
    this.timer=window.setTimeout(()=>this.panel.classList.remove('reveal'),2000)
  }
  private place(){
    if(this.panel.hidden)return
    const aspect=this.video.videoWidth/(this.video.videoHeight||1)||16/9
    const w=Math.min(innerWidth-16,Math.max(178,Math.min(innerWidth*(this.large?.54:.294),innerHeight*(this.large?.56:.335)*aspect)))
    const h=Math.min(innerHeight-16,Math.max(87,Math.min(w/aspect,innerHeight*(this.large?.65:.45))))
    const style=this.panel.style
    style.width=w+'px';style.height=h+'px'
    style.left=8+this.left*(innerWidth-w-16)+'px'
    style.top=8+this.top*(innerHeight-h-16)+'px'
  }
  choose(tour:boolean){
    if(!this.loaded){
      this.left=tour||innerWidth<innerHeight?.5:0
      this.top=innerWidth<innerHeight?.17:tour?0:.255
    }
    this.picker.click()
  }
  toggle(){
    if(!this.loaded)return
    this.playing=!this.playing
    this.apply()
  }
  visible(active:boolean,lang:Language){
    this.active=active
    this.ru=lang==='ru'
    if(this.loaded)this.apply()
  }
  private apply(){
    this.labels()
    this.panel.hidden=!this.active
    if(this.active){
      this.place()
      this.reveal()
    }
    if(!this.active||!this.playing)this.video.pause()
    else if(this.video.paused){
      const url=this.source
      void this.video.play().catch(err=>{
        if(url!==this.source||!this.active||err.name==='AbortError')return
        this.playing=false
        this.labels()
        this.reveal()
      })
    }
  }
  release(){
    if(!this.source)return
    const url=this.source
    this.source=''
    this.playing=false
    this.drag=undefined
    this.panel.hidden=true
    this.video.pause()
    this.video.removeAttribute('src')
    this.video.load()
    this.seek.value='0'
    URL.revokeObjectURL(url)
    clearTimeout(this.timer)
  }
}

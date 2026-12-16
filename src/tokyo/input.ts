import type { Controls } from './drive'
import { clamp } from './course'

const hot = new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight',
  'KeyF','KeyT','KeyZ','KeyX','KeyV','KeyW','KeyS','KeyA','KeyD','KeyB','KeyQ','KeyE','KeyC','KeyL','KeyH','KeyR','KeyM','Enter','Escape','KeyP',
  'KeyN','Equal','Minus','NumpadAdd','NumpadSubtract'])
export function trigger(value:number){
  return clamp((value-.06)/.94,0,1)
}
export function thumbstick(value:number){
  return Math.sign(value)*clamp((Math.abs(value)-.12)/.88,0,1)
}
export class Input {
  private held=new Set<string>()
  private taps=new Map<number,string>()
  private gamepadButtons=new Set<number>()
  private drag?:{x:number,ip:number}
  private signal=0
  private until=0
  touch=navigator.maxTouchPoints>0||matchMedia('(pointer: coarse)').matches
  rear=false
  constructor(private act:(key:string)=>void,private spin:(dx:number)=>void){
    window.addEventListener('keydown',e=>{
      if(e.metaKey||e.ctrlKey||e.altKey||!hot.has(e.code))return
      if(e.target instanceof HTMLInputElement&&e.code.startsWith('Arrow'))return
      if((e.code==='Enter'||e.code==='Space')&&document.activeElement instanceof HTMLButtonElement&&document.activeElement.matches(':focus-visible'))return
      e.preventDefault()
      if(e.repeat||this.held.has(e.code))return
      this.held.add(e.code)
      if(e.code==='KeyQ'||e.code==='KeyE'){
        this.signal=e.code==='KeyQ'?-1:1
        this.until=performance.now()+1800
      }
      this.act(e.code)
    })
    window.addEventListener('keyup',e=>this.held.delete(e.code))
    window.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch')this.touch=true
      const el=(e.target as Element)?.closest<HTMLElement>('[data-hold]')
      if(el?.dataset.hold){
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
        el.classList.add('on')
        this.taps.set(e.pointerId,el.dataset.hold)
      }else if((e.target as HTMLElement).id==='game'){
        this.drag={x:e.clientX,ip:e.pointerId}
      }
    })
    const release=(e:PointerEvent)=>{
      const key=this.taps.get(e.pointerId)
      this.taps.delete(e.pointerId)
      if(key&&![...this.taps.values()].includes(key))document.querySelector('[data-hold="'+key+'"]')?.classList.remove('on')
      if(e.pointerId===this.drag?.ip)this.drag=undefined
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)window.addEventListener(type,release)
    window.addEventListener('pointermove',e=>{
      if(this.drag&&this.drag.ip===e.pointerId){
        this.spin((e.clientX-this.drag.x)*5.7/window.innerWidth)
        this.drag.x=e.clientX
      }
    })
    window.addEventListener('contextmenu',e=>e.preventDefault())
    document.addEventListener('dragstart',e=>e.preventDefault())
  }
  clear(){
    this.held.clear();this.taps.clear();this.drag=undefined
    this.signal=0;this.rear=false
    document.querySelectorAll('[data-hold].on').forEach(n=>n.classList.remove('on'))
  }
  private down(...keys:string[]){
    for(const k of keys)if(this.held.has(k))return true
    for(const value of this.taps.values())if(keys.includes(value))return true
    return false
  }
  read():Controls{
    let pad:Gamepad|null=null
    try{pad=navigator.getGamepads?.().find(p=>p?.connected&&p.mapping==='standard')??null}catch{/* Gamepad permission varies by iframe. */}
    const button=(n:number)=>pad?.buttons[n]?.value??0
    if(pad){
      for(const [i,key] of [[9,'Escape'],[3,'KeyC'],[0,'Enter'],[1,'Escape'],[4,'KeyF'],[12,'Equal'],[13,'Minus']] as const){
        if(button(i)>.55){
          if(!this.gamepadButtons.has(i))this.act(key)
          this.gamepadButtons.add(i)
        }else this.gamepadButtons.delete(i)
      }
    }else this.gamepadButtons.clear()
    const axis=thumbstick(pad?.axes[0]??0)
    const left=this.down('KeyA','ArrowLeft','left'),right=this.down('KeyD','ArrowRight','right')
    const steer=clamp(+right-+left+axis+button(15)-button(14),-1,1)
    const brake=Math.max(+this.down('KeyS','ArrowDown','brake'),trigger(button(6)))
    this.rear=this.down('KeyB','rear')||button(10)>.5
    return { steer,brake,gas:brake>.1?0:this.down('KeyW','ArrowUp','gas')?1:trigger(button(7)),
      handbrake:this.down('Space','slide')||button(2)>.5,
      nitro:this.down('ShiftLeft','ShiftRight','boost')||button(5)>.5,
      signal:performance.now()<this.until?this.signal:0 }
  }
}

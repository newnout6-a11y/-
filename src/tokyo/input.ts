import type { Controls } from './drive'
import { clamp } from './course'

const bindings:Record<string,string>={
  KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',KeyA:'left',ArrowLeft:'left',
  KeyD:'right',ArrowRight:'right',Space:'slide',KeyJ:'slide',KeyB:'rear',
  ShiftLeft:'boost',ShiftRight:'boost'
}
const hot=new Set([...Object.keys(bindings),'KeyF','KeyT','KeyX','KeyQ','KeyE','KeyC','KeyL','KeyV',
  'KeyH','KeyR','KeyM','Enter','Escape','KeyP','KeyN','KeyZ','Equal','Minus','NumpadAdd','NumpadSubtract'])
export function trigger(value:number){
  return clamp((value-.06)/.94,0,1)
}
export function thumbstick(value:number){
  return Math.sign(value)*clamp((Math.abs(value)-.12)/.88,0,1)
}

// Sources are distinct even when two fingers or two bindings do the same
// thing. In a fast switchback the last depressed direction wins until lifted.
export class DrivingKeys {
  private held=new Map<string,string>()
  private tap=false
  private shiftTap=false
  private steerTap=0
  press(source:string,action=bindings[source]??source){
    if(this.held.has(source))return false
    this.held.set(source,action)
    if(action==='slide')this.tap=true
    if(action==='boost')this.shiftTap=true
    if(action==='left'||action==='right')this.steerTap=action==='left'?-1:1
    return true
  }
  release(source:string){
    const action=this.held.get(source)
    this.held.delete(source)
    return action
  }
  down(action:string){
    for(const value of this.held.values())if(value===action)return true
    return false
  }
  get steer(){
    let steer=0
    for(const action of this.held.values()){
      if(action==='left')steer=-1
      else if(action==='right')steer=1
    }
    return steer
  }
  // A tap entirely between two animation frames still reaches the car.
  // A direction that is still held always wins over a released tap.
  steering(){return this.steer||this.steerTap}
  handbrake(touring:boolean){
    return this.tap||this.down('slide')||touring&&(this.shiftTap||this.down('boost'))
  }
  consumed(){this.tap=this.shiftTap=false;this.steerTap=0}
  clear(){this.held.clear();this.consumed()}
}

export class Input {
  private keys=new DrivingKeys()
  private gamepadButtons=new Set<number>()
  private drag?:{x:number;y:number;ip:number}
  private mouse?:number
  private signal=0
  private until=0
  touch=navigator.maxTouchPoints>0||matchMedia('(pointer: coarse)').matches
  rear=false
  get dragging(){return !!this.drag}
  constructor(private act:(key:string)=>void,private spin:(dx:number,dy:number,zoom:number)=>void){
    window.addEventListener('keydown',e=>{
      if(e.metaKey||e.ctrlKey||e.altKey||!hot.has(e.code))return
      if(e.target instanceof HTMLInputElement)return
      const driving=document.body.dataset.view==='drive'
      if((e.code==='Enter'||!driving&&e.code==='Space')&&document.activeElement instanceof HTMLButtonElement&&document.activeElement.matches(':focus-visible'))return
      e.preventDefault()
      if(e.repeat||!this.keys.press(e.code))return
      if(e.code==='KeyQ'||e.code==='KeyE'){
        this.signal=e.code==='KeyQ'?-1:1
        this.until=performance.now()+1800
      }
      this.act(e.code)
    },true)
    window.addEventListener('keyup',e=>this.keys.release(e.code),true)
    window.addEventListener('pointerdown',e=>{
      if(e.pointerType==='touch')this.touch=true
      const target=e.target as Element
      const el=target.closest<HTMLElement>('[data-hold]')
      if(el?.dataset.hold){
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
        el.classList.add('on')
        this.keys.press('pointer'+e.pointerId,el.dataset.hold)
      }else if(target.id==='game'){
        if(e.pointerType==='mouse'&&(e.button===0||e.button===2)){
          target.setPointerCapture(e.pointerId)
          this.mouse=e.pointerId
          this.mouseButtons(e)
        }else if(e.button===2&&document.body.dataset.view==='drive'){
          e.preventDefault()
          target.setPointerCapture(e.pointerId)
          this.keys.press('pointer'+e.pointerId,'slide')
        }else if(e.button===0&&!this.drag){
          target.setPointerCapture(e.pointerId)
          this.drag={x:e.clientX,y:e.clientY,ip:e.pointerId}
        }
      }
    },true)
    const release=(e:PointerEvent)=>{
      // Chrome may drop capture between the first mouseup of a chord
      // and the last. The other button is still physically down.
      if(e.type==='lostpointercapture'&&e.pointerId===this.mouse&&(e.buttons&3)){
        this.mouseButtons(e)
        return
      }
      if(e.pointerId===this.mouse)this.mouse=undefined
      const key=this.keys.release('pointer'+e.pointerId)
      if(key&&!this.keys.down(key))document.querySelector('[data-hold="'+key+'"]')?.classList.remove('on')
      if(e.pointerId===this.drag?.ip)this.drag=undefined
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'] as const)window.addEventListener(type,release,true)
    window.addEventListener('pointermove',e=>{
      if(e.pointerId===this.mouse)this.mouseButtons(e)
      if(this.drag&&this.drag.ip===e.pointerId){
        this.spin((e.clientX-this.drag.x)*5.7/window.innerWidth,(e.clientY-this.drag.y)*1.1/window.innerHeight,0)
        this.drag.x=e.clientX;this.drag.y=e.clientY
      }
    },true)
    window.addEventListener('wheel',e=>{
      const view=document.body.dataset.view
      if((view!=='drive'&&view!=='photo')||(e.target as HTMLElement).id!=='game'||e.ctrlKey||e.metaKey)return
      e.preventDefault()
      this.spin(0,0,clamp(e.deltaY*(e.deltaMode===0?.006:.2),-1,1))
    },{passive:false,capture:true})
    window.addEventListener('contextmenu',e=>e.preventDefault())
    document.addEventListener('dragstart',e=>e.preventDefault())
  }
  // After the first mouse button, a chord changes the pointer's button
  // mask without another pointerdown or pointerup. Keep both holds alive.
  private mouseButtons(e:PointerEvent){
    const key='pointer'+e.pointerId
    if(e.buttons&2&&document.body.dataset.view==='drive')this.keys.press(key,'slide')
    else this.keys.release(key)
    if(e.buttons&1)this.drag??={x:e.clientX,y:e.clientY,ip:e.pointerId}
    else if(this.drag?.ip===e.pointerId)this.drag=undefined
  }
  clear(){
    this.keys.clear();this.drag=undefined;this.mouse=undefined
    this.signal=0;this.rear=false
    document.querySelectorAll('[data-hold].on').forEach(n=>n.classList.remove('on'))
  }
  consumed(){this.keys.consumed()}
  read(touring=false,delta=0):Controls{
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
      const x=thumbstick(pad.axes[2]??0),y=thumbstick(pad.axes[3]??0)
      if(x||y)this.spin(-x*delta*3.6,y*delta*1.12,0)
    }else this.gamepadButtons.clear()
    const axis=thumbstick(pad?.axes[0]??0)
    const steer=clamp(this.keys.steering()+axis+button(15)-button(14),-1,1)
    const brake=Math.max(+this.keys.down('brake'),trigger(button(6)))
    this.rear=this.keys.down('rear')||button(10)>.5
    return {steer,brake,gas:Math.max(+this.keys.down('gas'),trigger(button(7))),
      handbrake:this.keys.handbrake(touring)||button(2)>.5,
      nitro:!touring&&(this.keys.down('boost')||button(5)>.5),
      signal:performance.now()<this.until?this.signal:0}
  }
}

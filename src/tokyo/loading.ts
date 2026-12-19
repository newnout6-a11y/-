// Capture the initial group of requests. Nested work (a car's paint texture,
// decompression, GPU upload) belongs to its enclosing task. Never move the
// bar backwards, and keep the final slot until the first frame is presented.
let meter:HTMLProgressElement|undefined
let out:HTMLOutputElement|undefined
let sealed=false
let total=1,done=0
export function beginLoading(){
  const splash=document.getElementById('arrival')
  meter=splash?.querySelector('progress')??undefined
  out=splash?.querySelector('output')??undefined
}
function display(){
  if(!meter||!out||!sealed)return
  meter.max=total
  meter.value=done
  out.textContent=done+' / '+total
}
export function startup<T>(task:Promise<T>):Promise<T>{
  if(!meter||sealed)return task
  total++
  return task.then(result=>{done++;display();return result})
}
export function allRequested(){
  sealed=true
  display()
}
export function endLoading(success:boolean){
  const splash=document.getElementById('arrival')
  if(!splash)return
  if(success){
    done++
    display()
    splash.dataset.ready=''
    window.setTimeout(()=>splash.remove(),360)
  }else splash.remove()
  meter=undefined
  out=undefined
}

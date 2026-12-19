import {Course} from '../course'
import {makeSection} from './forest'
import type {PassData,Request} from './approach'
import {sampleHeight} from './elevation'
import {makeStand} from './stand'
import type {Shape} from './batch'

const course=new Course('pass')
let tables:PassData
const height=(x:number,z:number)=>sampleHeight(tables.grid,x,z)
function buffers(data:Shape){
  return Object.values(data).filter(ArrayBuffer.isView).map(view=>view.buffer as ArrayBuffer)
}
self.onmessage=({data}:MessageEvent<Request>)=>{
  if('init' in data){
    tables=data.init
    return
  }
  const {id}=data
  if('start' in data){
    const value=makeSection(course,data.start,{height,props:tables.props,workshop:tables.workshop})
    self.postMessage({id,value},{transfer:[...buffers(value.ground),...buffers(value.rail)]})
  }else{
    const {seeds,objects,detail}=data.planting
    const value=makeStand(tables,seeds,objects,detail)
    self.postMessage({id,value},{transfer:value.flatMap(buffers)})
  }
}

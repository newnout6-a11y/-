import manifest from '../media/world/props.json'

export type Item=keyof typeof manifest
export type ItemMesh={vertices:Float32Array;indices:Uint16Array}

/** Shared vertex views into the Poly Haven collection baked by props.mjs.
 * Each item is in metres, centred on the floor, with +Y pointing up. */
export class PropLibrary {
  readonly models={} as Record<Item,ItemMesh>
  constructor(bytes:ArrayBuffer){
    const data=new DataView(bytes)
    let offset=0
    const word=()=>{
      if(offset+4>bytes.byteLength)throw new Error('Truncated prop directory')
      const v=data.getUint32(offset,true)
      offset+=4
      return v
    }
    if(word()!==0x31474f54)throw new Error('Prop library version')
    for(const key of Object.keys(manifest) as Item[]){
      const count=word(),length=word()
      if(!count||count>=65536||!length||length%3||offset+36*count+2*length>bytes.byteLength)
        throw new Error('Invalid prop '+key)
      const vertices=new Float32Array(bytes,offset,9*count)
      offset+=36*count
      const indices=new Uint16Array(bytes,offset,length)
      offset+=2*(length+(length&1))
      for(const i of indices)if(i>=count)throw new Error('Invalid index in '+key)
      this.models[key]={vertices,indices}
    }
    if(offset!==bytes.byteLength)throw new Error('Prop library size')
  }
}

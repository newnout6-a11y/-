// Inverse of art/tokyo/landscape_codec.py. Restore the interleaved TG02
// bytes in place. Reuse the height-plane scratch space for all mesh blocks.
export function decodeLandscape(raw:ArrayBuffer){
  const bytes=new Uint8Array(raw),view=new DataView(raw)
  if(bytes.length<28||view.getUint32(0,true)!==0x33304754)throw new Error('Landscape encoding')
  const size=view.getUint32(16,true)
  const blocks=view.getUint32(20,true)+view.getUint32(24,true)
  if(size<2||size>3073||blocks>300||28+2*size*size>bytes.length)throw new Error('Landscape dimensions')
  let at=28,temp=new Uint8Array(size*size*2)
  const copy=(n:number)=>{
    if(at+n>bytes.length)throw new Error('Truncated landscape')
    if(temp.length<n)temp=new Uint8Array(n)
    temp.set(bytes.subarray(at,at+n))
  }
  const signed=(v:number)=>(v>>>1)^-(v&1)
  const count=size*size
  copy(2*count)
  for(let i=0;i<count;i++,at+=2){
    const above=i>=size?view.getInt16(at-size*2,true):0
    view.setInt16(at,above+signed(temp[i]|temp[count+i]<<8),true)
  }
  for(let k=0;k<blocks;k++){
    if(at+8>bytes.length)throw new Error('Truncated landscape header')
    const vertices=view.getUint32(at,true),indices=view.getUint32(at+4,true)
    if(vertices>500000||indices>3000000||indices%3)throw new Error('Landscape block')
    at+=8
    copy(20*vertices)
    for(let field=0;field<20;field++){
      const base=field*vertices
      let value=0
      for(let i=0,j=at+field;i<vertices;i++,j+=20){
        const v=temp[base+i]
        bytes[j]=field<12?v:(value+=v)
      }
    }
    at+=20*vertices
    const wide=vertices>=65536
    copy(indices*(wide?4:2))
    let index=0
    for(let i=0;i<indices;i++){
      let code=temp[i]|temp[indices+i]<<8
      if(wide)code|=temp[indices*2+i]<<16|temp[indices*3+i]<<24
      index=wide?(index+signed(code))>>>0:(index+signed(code))&65535
      if(index>=vertices)throw new Error('Landscape index')
      if(wide){view.setUint32(at,index,true);at+=4}
      else{view.setUint16(at,index,true);at+=2}
    }
  }
  if(at!==raw.byteLength)throw new Error('Landscape length')
  view.setUint32(0,0x32304754,true)
  return raw
}

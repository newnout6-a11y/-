import type {CarId} from './cars'
import {clamp,random,type Route} from './course'
import type {Drive} from './drive'
import {allowOtherAudio,defaults,engineLayers,roadside,type Mixer} from './acoustics'
import recordings from './media/sound/recordings.json'
import recordingUrl from './media/sound/hakone.mp3?url'

type Sample=keyof typeof recordings.loops
type Layer={source:AudioBufferSourceNode;gain:GainNode}
type Effect='marker'|'cone'|'tap'|'go'|'reward'|'hit'|'near'|'boost'|'horn'|'gate'
const glide=(p:AudioParam,value:number,t:number,duration=.048)=>p.setTargetAtTime(value,t,duration)

/** A single, non-exclusive context for the whole game. No media element,
 * background music, global keyboard hooks or audio on initial page load. */
export class Sound {
  private ctx?:AudioContext
  private bus!:GainNode
  private motor!:GainNode
  private road!:GainNode
  private effects!:GainNode
  private intake!:BiquadFilterNode
  private water!:StereoPannerNode
  private tunnel!:GainNode
  private hiss!:GainNode
  private wind!:GainNode
  private samples?:Record<Sample,Layer>
  private settings:Mixer=defaults
  private muted=false
  private gesture=false
  private gear=0
  private indicator=0
  private previous?:CarId
  private playing=false
  private loading=false

  unlock(){
    this.gesture=true
    this.sync()
  }
  set(settings:Mixer,blocked:boolean){
    this.settings=settings
    this.muted=blocked
    this.sync()
  }
  private sync(){
    const s=this.settings
    const audible=this.gesture&&s.sound&&!this.muted&&s.volume>0&&(s.motor+s.road+s.effects>0)
    if(!audible){
      if(this.ctx&&this.playing){
        this.playing=false
        this.bus.gain.cancelScheduledValues(this.ctx.currentTime)
        this.bus.gain.setValueAtTime(0,this.ctx.currentTime)
        void this.ctx.suspend().catch(()=>{})
      }
      return
    }
    if(!this.ctx){
      if(!window.AudioContext)return
      allowOtherAudio(navigator)
      try{this.build(new AudioContext())}catch{return}
    }
    const c=this.ctx!
    if(!this.playing||c.state==='suspended')void c.resume().catch(()=>{})
    this.playing=true
    const now=c.currentTime
    glide(this.bus.gain,s.volume*.88,now,.025)
    glide(this.motor.gain,s.motor,now)
    glide(this.road.gain,s.road,now)
    glide(this.effects.gain,s.effects,now)
    if(!this.loading&&!this.samples&&(s.motor||s.road))void this.load(c)
  }
  private build(c:AudioContext){
    this.bus=c.createGain()
    this.bus.gain.value=0
    const comp=c.createDynamicsCompressor()
    comp.threshold.value=-15
    comp.ratio.value=5
    this.bus.connect(comp).connect(c.destination)
    this.motor=c.createGain()
    this.road=c.createGain()
    this.effects=c.createGain()
    for(const channel of [this.motor,this.road,this.effects]){
      channel.gain.value=0
      channel.connect(this.bus)
    }
    this.intake=c.createBiquadFilter()
    this.intake.type='lowpass'
    this.intake.Q.value=.4
    this.intake.connect(this.motor)
    this.water=c.createStereoPanner()
    this.water.connect(this.road)
    // Two early reflections from the walls and a damped tail. All three
    // feeds are downstream of the vehicle/road sliders, including the echo.
    this.tunnel=c.createGain()
    this.tunnel.gain.value=0
    this.motor.connect(this.tunnel)
    this.road.connect(this.tunnel)
    for(const pan of [-.6,.6]){
      const delay=c.createDelay(.25),filter=c.createBiquadFilter()
      const feedback=c.createGain(),out=c.createStereoPanner()
      delay.delayTime.value=pan<0?.073:.103
      filter.type='lowpass';filter.frequency.value=1750
      feedback.gain.value=.36
      out.pan.value=pan
      this.tunnel.connect(delay).connect(filter).connect(out).connect(this.bus)
      filter.connect(feedback).connect(delay)
    }
    this.hiss=this.noise(c,930,.59,66)
    this.wind=this.noise(c,248,.41,773)
    this.ctx=c
  }
  private async load(c:AudioContext){
    this.loading=true
    try{
      const response=await fetch(recordingUrl)
      if(!response.ok)return
      const data=await c.decodeAudioData(await response.arrayBuffer())
      const layers={} as Record<Sample,Layer>
      for(const name of Object.keys(recordings.loops) as Sample[]){
        const [start,length]=recordings.loops[name]
        const source=c.createBufferSource(),gain=c.createGain()
        source.buffer=data;source.loop=true
        source.loopStart=start/recordings.rate
        source.loopEnd=(start+length)/recordings.rate
        gain.gain.value=0
        const to=name==='river'?this.water:name==='grove'||name==='tyre'?this.road:this.intake
        source.connect(gain).connect(to)
        source.start(0,source.loopStart)
        layers[name]={source,gain}
      }
      this.samples=layers
    }catch{/* A missing recording should never interrupt a drive. */}
    finally{this.loading=false}
  }
  private noise(c:AudioContext,hz:number,q:number,seed:number){
    const b=c.createBuffer(1,3*c.sampleRate,c.sampleRate),data=b.getChannelData(0)
    const r=random(seed)
    for(let i=0;i<data.length;i++)data[i]=r()*2-1
    const source=c.createBufferSource(),f=c.createBiquadFilter(),gain=c.createGain()
    source.buffer=b;source.loop=true;f.type='bandpass';f.frequency.value=hz;f.Q.value=q
    gain.gain.value=0
    source.connect(f).connect(gain).connect(this.road)
    source.start()
    return gain
  }
  private transient(hz:number,length:number,volume:number,type:OscillatorType='sine',drop=.47,at=0,channel=this.effects){
    const ctx=this.ctx
    if(!ctx||!this.playing)return
    const start=ctx.currentTime+at,osc=ctx.createOscillator(),v=ctx.createGain()
    osc.frequency.setValueAtTime(hz,start);osc.type=type
    osc.frequency.exponentialRampToValueAtTime(hz*drop,start+length)
    v.gain.setValueAtTime(0,start)
    v.gain.linearRampToValueAtTime(volume,start+.005)
    v.gain.exponentialRampToValueAtTime(.0001,start+length)
    osc.connect(v).connect(channel)
    osc.start(start);osc.stop(start+length+.018)
  }
  ui(kind:Effect='tap',impact=1){
    if(kind==='tap')this.transient(415,.076,.093,'triangle',.2)
    if(kind==='reward'){this.transient(240,.13,.13);this.transient(350,.139,.12,'triangle',.6,.09)}
    if(kind==='go')this.transient(83,.18,.23)
    const strength=Math.sqrt(impact)
    if(kind==='hit'){
      this.transient(136,.23+strength*.13,.23*strength,'triangle',.23,0,this.road)
      this.transient(64,.39,.32*strength,'sine',.6,0,this.road)
    }
    if(kind==='cone')this.transient(215,.14,.25*strength,'triangle',.34,0,this.road)
    if(kind==='marker'){
      this.transient(270,.13,.34*strength,'triangle',.32,0,this.road)
      this.transient(127,.17,.38*strength,'triangle',.51,.034,this.road)
    }
    if(kind==='near')this.transient(101,.19,.08,'triangle',.64,0,this.road)
    if(kind==='gate')this.transient(520,.12,.09,'sine',.65)
    if(kind==='boost')this.transient(78,.44,.13,'triangle',2.6,0,this.motor)
    if(kind==='horn')for(const hz of [403,487])this.transient(hz,.48,.13,'square',.99,0,this.motor)
  }
  update(id:CarId,d?:Drive,route:Route='pass',garage=false){
    const ctx=this.ctx, layers=this.samples
    if(!ctx||!this.playing||!layers)return
    const t=ctx.currentTime
    const rpm=d?.rpm??818+Math.sin(t*2.8)*9
    const m=d?.speed??0
    const demand=d?.motion.load??0
    if(d&&this.gear&&this.gear!==d.gear)this.transient(79,.14,.092,'triangle',.55,0,this.motor)
    if(d?.pose.signal&&!this.indicator)this.transient(827,.052,.055,'triangle',.34,0,this.motor)
    this.indicator=d?.pose.signal??0
    this.gear=d?.gear??0
    const engine=engineLayers(id,rpm,demand)
    if(this.previous!==id){
      for(const key of ['idle','four2','six'] as const)glide(layers[key].gain.gain,0,t,.08)
      this.previous=id
    }
    for(const layer of engine.layers){
      const sound=layers[layer.sample]
      glide(sound.source.playbackRate,layer.rate,t,.036)
      glide(sound.gain.gain,layer.gain*(d?1:garage?.6:.38),t,.067)
    }
    const place=roadside(route,d?.distance??0,d?.offset??0,m,d?.yaw??0)
    const skid=clamp((d?.motion.scrub??0)+.28*Number(d?.atRail??false)*clamp(m/13,0,1),0,1)
    glide(this.intake.frequency,engine.cutoff,t,.073)
    glide(this.hiss.gain,clamp(m*.00273,0,.16)+skid*.15+(d?.impact??0)*.53,t,.086)
    glide(this.wind.gain,clamp(m*m*.000092,0,.21)+(d?.boost??0)*.28,t,.185)
    glide(this.tunnel.gain,place.echo*.315,t,.133)
    glide(layers.tyre.gain.gain,skid*.25,t,.048)
    glide(layers.tyre.source.playbackRate,.8+skid*.32,t,.121)
    glide(layers.grove.gain.gain,garage?0:place.birds,t,.39)
    glide(layers.river.gain.gain,place.water,t,.16)
    glide(this.water.pan,place.pan,t,.11)
  }
}

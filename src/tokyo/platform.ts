export type Language='ru'|'en'
export type SDK={
  environment?:{i18n?:{lang?:string}}
  features?:{LoadingAPI?:{ready:()=>void},GameplayAPI?:{start:()=>void,stop:()=>void}}
  on?:(event:'game_api_pause'|'game_api_resume',fn:()=>void)=>void
  adv?:{showRewardedVideo:(opts:{callbacks:{
    onOpen:()=>void,onRewarded:()=>void,onClose:()=>void,onError:(e:unknown)=>void
  }})=>void}
}
declare global { interface Window { YaGames?:{init:()=>Promise<SDK>} } }

export class Platform {
  private active=false
  private loaded=false
  private showing=false
  private paused=false
  private sdk?:SDK
  lang:Language='ru'
  constructor(private onPause:()=>void,private onResume:()=>void){}
  get blocked(){return this.showing||this.paused}
  get rewarded(){return !!this.sdk?.adv?.showRewardedVideo}
  connect(sdk:SDK){
    this.sdk=sdk
    const locale=sdk.environment?.i18n?.lang?.toLowerCase()
    this.lang=!locale||/^(ru|be|kk|uk|ky|uz|tg)(-|$)/.test(locale)?'ru':'en'
    sdk.on?.('game_api_pause',()=>{
      this.paused=true;this.gameplay(false);this.onPause()
    })
    sdk.on?.('game_api_resume',()=>{
      this.paused=false
      if(!this.showing)this.onResume()
    })
  }
  ready(){
    if(this.loaded)return
    this.loaded=true
    this.sdk?.features?.LoadingAPI?.ready()
  }
  gameplay(running:boolean){
    const next=running&&!this.blocked
    if(next===this.active)return
    this.active=next
    const api=this.sdk?.features?.GameplayAPI
    if(next)api?.start()
    else api?.stop()
  }
  watch(grant:()=>void,closed:(result:'paid'|'skipped'|'error')=>void){
    const adv=this.sdk?.adv
    if(!adv?.showRewardedVideo||this.blocked)return false
    this.showing=true
    this.gameplay(false)
    this.onPause()
    let paid=false,finished=false
    const close=(error=false)=>{
      if(finished)return
      finished=true
      this.showing=false
      if(!this.paused)this.onResume()
      closed(paid?'paid':error?'error':'skipped')
    }
    try{
      adv.showRewardedVideo({callbacks:{onOpen:()=>{},onRewarded:()=>{
        if(finished||paid)return
        paid=true;grant()
      },onClose:()=>close(),onError:()=>close(true)}})
    }catch{close(true)}
    return true
  }
}

/** The archive is served from a Yandex domain. Local preview stays offline
 * and has no ad action. A harness may provide a real SDK-shaped mock. */
export async function initialize(platform:Platform) {
  const local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
  if(!window.YaGames&&!local){
    const script=document.createElement('script')
    script.src='/sdk.js'
    await new Promise<void>(resolve=>{
      const end=()=>resolve()
      script.onload=end;script.onerror=end
      document.head.append(script)
      window.setTimeout(end,6500)
    })
  }
  if(window.YaGames){
    try{
      const sdk=await Promise.race([window.YaGames.init(),new Promise<null>(ok=>window.setTimeout(()=>ok(null),7200))])
      if(sdk)platform.connect(sdk)
    }catch{/* A failed SDK must not block an offline ride. */}
  }
}

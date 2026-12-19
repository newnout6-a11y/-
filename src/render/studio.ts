import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Common } from './atmosphere'
import type { CarId } from '../physics/cars'

const source = new URL('./studio/atelier.glb', import.meta.url)
let model: T.Group | undefined
let loading: Promise<void> | undefined

/** One local load per page, no third-party texture or decoding service. */
export function preloadStudio() {
  return (loading ??= new GLTFLoader().loadAsync(source.href).then(({ scene }) => {
    for (const part of ['Deck', 'Sweep', 'Glass', 'Softbox', 'Graphite', 'Bronze']) {
      if (!scene.getObjectByName(part)) throw Error('Missing studio component: ' + part)
    }
    model = scene
  }))
}

// Materials are authored in display space, as are the coachwork and circuit shaders.
// They use physical room coordinates so the daylight reaches the sweep, floor and
// the cube probe at the same angle. Texture samples are derived from one tiled noise.
const vertexShader = /* glsl */ `
varying vec3 p, n;
void main() {
  p=(modelMatrix*vec4(position,1.)).xyz;
  n=mat3(modelMatrix)*normal;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
const surface = /* glsl */ `
varying vec3 p, n;
uniform sampler2D uNoise;
float mask(float a, float b, float x) { return 1.-smoothstep(a,b,x); }
float sq01(float a) { return a*a; }
float hash21(vec2 v) {
  vec3 k=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  k+=dot(k,k.yzx+33.33);
  return fract((k.x+k.y)*k.z);
}
float band(float t, float pitch, float penumbra, float size) {
  float d=abs(fract(t/pitch+.5)-.5)*pitch;
  return mask(size,size+penumbra,d);
}
float noiseAt(vec2 pos) {
  return texture2D(uNoise,pos*.247).b-.5;
}
float falloff(vec3 pos) {
  // A bank of angled vertical fins casts a softer pattern on the far wall.
  float slide=pos.z-.486*pos.x+.13*pos.y;
  float wrap=pos.x+pos.y*1.67;
  float light=smoothstep(-10.,-1.,wrap)*(1.-smoothstep(9.2,15.3,wrap));
  light*=1.-.58*band(slide,1.65,.145+.016*abs(pos.x-8.),.026);
  light*=1.-.12*band(slide+.035,.33,.114,.024);
  return light*(1.-.42*band(wrap-1.6,5.67,.42,.035));
}
float roundBox(vec2 q, vec2 halfSize,float r) {
  vec2 xy=abs(q)-halfSize+r;
  return length(max(xy,vec2(0.)))+min(max(xy.x,xy.y),0.)-r;
}
`
const walls = surface + /* glsl */ `
uniform vec3 tint;
uniform int materialId;
void main() {
  vec3 normal=normalize(n);
  vec3 eye=normalize(cameraPosition-p);
  if(dot(normal,eye)<0.)normal=-normal;
  vec3 uvw=abs(normal);
  vec2 st=uvw.x>.71?p.zy:p.xy;
  float grain=noiseAt(st);
  float variation=texture2D(uNoise,st*.075).r-.5;
  float key=max(dot(normal,normalize(vec3(.72,.703,.52))),0.);
  float occlusion=mix(.46,1.,smoothstep(0.,.69,p.y));
  vec3 c=tint*(.67+.35*key+.045*grain+.11*variation)*occlusion;
  if(materialId==1) { // continuous coved plaster, the scene's soft fill
    float wrap=1.-smoothstep(1.71,6.15,p.y);
    float glow=exp(-.016*sq01(p.x+1.3)-.147*sq01(p.y-2.5));
    c=mix(vec3(.285,.304,.314),vec3(.741,.714,.65),.66*glow+.37*wrap);
    c+=vec3(.21,.201,.175)*falloff(p);
    c+=.008*grain+.052*variation;
    c*=.81+.19*smoothstep(.03,1.85,p.y);
    // The paint is on the building, not a billboard facing the camera.
    vec2 u=vec2(5.2-p.x,p.y-3.78);
    u.x-=u.y*.19;
    float zero=max(roundBox(u+vec2(1.16,0.),vec2(1.03,1.43),.48),
      -roundBox(u+vec2(1.16,0.),vec2(.463,.875),.15));
    float one=min(roundBox(u-vec2(.65,0.),vec2(.301,1.43),.015),
      roundBox(u-vec2(.331,1.16),vec2(.37,.27),.01));
    float ink=1.-smoothstep(-.012,.012,min(zero,one));
    c=mix(c,vec3(.194,.214,.212)+.137*glow+.157*falloff(p),.6*ink);
    float stripe=mask(.031,.045,abs(u.y+1.69))*mask(1.765,1.786,abs(u.x+.48));
    c=mix(c,vec3(.94,.67,.19),stripe*.85);
  } else if(materialId==2) { // translucent fluted glass
    float pin=sin(st.x*163.)*.008+.02*variation;
    float center=exp(-.06*sq01(p.y-4.3));
    c=mix(vec3(.53,.597,.626),vec3(.989,.959,.867),center);
    c+=.048*sin(st.x*.54+.2)+pin+.006*grain;
    c-=.047*band(st.x+.35,1.65,.24,.03);
    c-=.084*band(p.y-1.43,2.77,.28,.047);
  } else if(materialId==3) { // silk diffusion softboxes
    c=vec3(.99,.985,.96)-.03*(1.-smoothstep(.05,.98,uvw.y))+.003*grain;
  } else if(materialId==4) { // brushed aluminium
    float polish=pow(1.-max(0.,dot(normal,eye)),3.);
    c+=.21*polish+.088*smoothstep(.3,.42,uvw.x);
    c+=.043*noiseAt(vec2(st.x*2.,st.y*.25));
  } else if(materialId==5) {
    c*=.74+.3*smoothstep(.4,2.,p.y);
    c+=vec3(.085,.06,.042)*pow(1.-abs(dot(normal,eye)),2.);
  }
  gl_FragColor=vec4(c,1.);
}`
const floor = surface + /* glsl */ `
uniform vec2 resolution;
uniform vec2 carScale;
uniform sampler2D reflection;
uniform float reflecting;
void main(){
  vec2 pos=p.xz;
  vec2 s=pos/carScale;
  vec3 view=normalize(cameraPosition-p);
  float grain=noiseAt(pos);
  float fleck=texture2D(uNoise,pos*.054).r-.5;
  float cloud=texture2D(uNoise,pos*.096).g-.5;
  float light=falloff(p);
  vec3 c=mix(vec3(.239,.246,.259),vec3(.57,.553,.514),light);
  c+=vec3(.122,.109,.092)*exp(-.12*sq01(pos.y-5.42)-.026*sq01(pos.x+1.5));
  c+=.039*grain+.115*fleck+.052*cloud;
  vec2 cells=(pos+.17)/3.6;
  vec2 dist=abs(fract(cells+.5)-.5)*3.6;
  float aa=max(.0018,length(fwidth(pos))*.34);
  float r=length(pos);
  float seams=mask(.002,.002+aa,min(dist.x,dist.y));
  c+=smoothstep(3.18,3.2,r)*(.024*(hash21(floor(cells))-.5)-.091*seams);
  // A flush photography turntable: recessed inner seal and brushed outer inlay.
  c-=mask(.013,.013+aa,abs(r-3.162))*.14;
  c+=mask(.007,.007+aa,abs(r-3.195))*(.105+.092*grain);
  c-=mask(.002,.002+aa,abs(r-3.087))*.052;
  c-=.023*mask(3.14,3.16,r);
  float marking=mask(.017,.017+aa,abs(r-3.32))*
    max(mask(.53,.53+aa,abs(pos.y)),mask(.53,.53+aa,abs(pos.x)));
  c=mix(c,vec3(.85,.64,.244),.82*marking);
  float broad=exp(-.75*sq01((s.x+.29)/1.54)-.74*sq01((s.y+.16)/2.72));
  float body=mask(-.13,.48,roundBox(s,vec2(.87,2.05),.29));
  vec2 nearWheel=abs(s)-vec2(.806,1.325);
  float wheel=exp(-sq01(nearWheel.x/.225)-sq01(nearWheel.y/.286));
  float contact=exp(-sq01(nearWheel.x/.135)-sq01(nearWheel.y/.114));
  c*=max(.105,1.-.59*broad-.406*body-.69*wheel-.32*contact);
  vec2 uv=gl_FragCoord.xy/resolution;
  if(reflecting>.5){
    float blur=.003+.0035*smoothstep(1.4,5.,r);
    vec2 q=uv+vec2(grain,cloud)*blur;
    vec4 bounce=texture2D(reflection,q)*.24;
    for(int j=0;j<8;j++){
      float u=float(j)*2.4;
      vec2 d=vec2(cos(u)*.66,sin(u))*(1.+float(j)*.16)*blur;
      bounce+=.095*texture2D(reflection,q+d);
    }
    float power=(.07+.22*pow(1.-abs(view.y),3.))*smoothstep(.48,1.22,r);
    c=c*(1.-power*bounce.a)+power*bounce.rgb;
  }
  c+=.024*vec3(.83,.88,.90)*pow(1.-abs(view.y),4.)*(1.-broad);
  gl_FragColor=vec4(c,1.);
}`

const swatch: Record<string,[number,number,number]> = {
  Acoustic:[.209,.232,.241],Graphite:[.081,.095,.107],Alloy:[.54,.56,.556],
  Porcelain:[.761,.746,.697], Amber:[1.,.704,.115], Bronze:[.455,.326,.21],Void:[.056,.059,.062],
}
const kind: Record<string,number> = { Sweep:1, Glass:2, Softbox:3, Alloy:4, Bronze:5 }

/** Used on the menu and in the garage. It never joins the course's draw list. */
export class Studio {
  readonly group = new T.Group()
  readonly carrier = new T.Group()
  readonly scene = new T.Scene()
  readonly mirror = new T.WebGLRenderTarget(1, 1)
  private readonly size = new T.Vector2()
  private readonly scale = new T.Vector2(1,1)
  private readonly enabled = {value: 0}
  constructor(common: Common) {
    if (!model) throw Error('The studio has not been loaded')
    for (const original of model.children) {
      if (!(original instanceof T.Mesh)) continue
      const name=original.name
      const deck=name==='Deck'
      const material=new T.ShaderMaterial({
        uniforms:{
          uNoise: common.uNoise,
          ...deck ? {
            resolution: {value:this.size}, carScale:{value:this.scale},
            reflection:{value:this.mirror.texture},reflecting:this.enabled,
          } : {
            tint:{value:new T.Vector3(...(swatch[name]??[.5,.5,.5] as [number,number,number]))},
            materialId:{value:kind[name]??0},
          },
        },
        side:T.DoubleSide,vertexShader,fragmentShader:deck?floor:walls
      })
      const mesh = new T.Mesh(original.geometry,material)
      mesh.name='Studio '+name
      this.group.add(mesh)
    }
    this.scene.add(this.group,this.carrier)
  }
  resize(w:number,h:number) {
    this.size.set(w,h)
    const factor=Math.min(.46,800/w)
    this.mirror.setSize(Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor)))
  }
  setCar(id:CarId) {
    this.scale.set(id === 'briz' ? .948 : 1, id === 'briz' ? .915 : 1)
  }
  prepareProbe(){ this.enabled.value=0 }
  // Draw the actual inverted car with the same lens; transparency is preserved in
  // the off-screen target. There is no duplicate geometry or mirrored world.
  reflect(r:T.WebGLRenderer,eye:T.PerspectiveCamera,active:boolean) {
    this.enabled.value=active?1:0
    if (!active) return
    const old=r.getRenderTarget()
    const alpha=r.getClearAlpha()
    this.group.visible=false
    this.carrier.scale.y=-1
    r.setClearAlpha(0)
    r.setRenderTarget(this.mirror)
    r.render(this.scene,eye)
    r.setRenderTarget(old)
    r.setClearAlpha(alpha)
    this.carrier.scale.y=1
    this.group.visible=true
  }
}


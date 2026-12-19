import * as T from 'three'
import { clamp, damp } from '../math'
import type { Race } from '../simulation/race'
import { pillarPoint } from './interior'
import { inTunnel } from '../simulation/track'
import { type Common, shared } from './atmosphere'
import { Pane, H, type Drop, type PaneView } from './pane'

const screenVertex = /* glsl */ `
varying vec2 tc;
void main() {
  tc=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`

const blurFragment = /* glsl */ `
varying vec2 tc;
uniform vec2 axis;
uniform sampler2D image;
uniform float firstPass;
vec3 threshold(vec2 at){
  vec3 col=texture2D(image,at).rgb;
  float l=max(col.r,max(col.g,col.b));
  return col*mix(1.,smoothstep(.63,1.,l),firstPass);
}
void main(){
  vec3 c=threshold(tc)*.227;
  c+=(threshold(tc+axis*1.38)+threshold(tc-axis*1.38))*.316;
  c+=(threshold(tc+axis*3.23)+threshold(tc-axis*3.23))*.0705;
  gl_FragColor=vec4(c,1.);
}`

const finalFragment =
  shared +
  /* glsl */ `
varying vec2 tc;
uniform sampler2D image, depth, rain, bloomTex;
uniform vec2 pixel, panePixel, frame;
uniform vec4 blade, lens, leftEdge,rightEdge;
uniform float driver;
uniform float cabin, wake, afterglow, press, wiping, amount;

// Geometry-edge anti-aliasing in presentation space; the instrument cluster
// and HUD are rendered later and stay pixel-sharp. Skip the pass on low.
float lumaK(vec3 rgb) {return dot(rgb,vec3(.256,.671,.073));}
vec3 edgeResolve(vec2 at,vec3 center) {
  vec3 up=texture2D(image,at+vec2(0.,pixel.y)).rgb;
  vec3 down=texture2D(image,at-vec2(0.,pixel.y)).rgb;
  vec3 left=texture2D(image,at-vec2(pixel.x,0.)).rgb;
  vec3 right=texture2D(image,at+vec2(pixel.x,0.)).rgb;
  float Y0=lumaK(center),Y1=lumaK(up),Y2=lumaK(down),Y3=lumaK(left),Y4=lumaK(right);
  float hi=max(Y0,max(max(Y1,Y2),max(Y3,Y4)));
  float lo=min(Y0,min(min(Y1,Y2),min(Y3,Y4)));
  if(hi-lo<max(.055,hi*.11)) return center;
  vec2 tangent=vec2(Y2-Y1,Y4-Y3);
  tangent/=max(max(abs(tangent.x),abs(tangent.y)),.042);
  vec3 adjacent=(up+down+left+right)*.25;
  vec3 along=.5*(texture2D(image,at+.69*pixel*tangent).rgb+texture2D(image,at-.69*pixel*tangent).rgb);
  float sparkle=smoothstep(.12,.48,abs(Y0-lumaK(adjacent)));
  return mix(center,mix(along,adjacent,.23+.17*sparkle),.45+.24*sparkle);
}
vec3 focus(vec2 at){
  vec3 c=texture2D(image,at).rgb;
  if(uQuality>.4) c=edgeResolve(at,c);
  if(uHero>.02){
    float z=texture2D(depth,at).x;
    float dist=45.75/(610.-z*609.925);
    float unfocused=smoothstep(9.3,42.,dist)*uHero;
    if(unfocused>.01) {
      vec2 radius=vec2(pixel.x,pixel.y)*unfocused*3.85;
      vec3 defocus=vec3(0.);
      for(int j=0;j<11;j++){
        float a=float(j)*2.3999;
        vec2 duv=vec2(cos(a),sin(a))*radius*sqrt((float(j)+.5)/11.);
        defocus+=texture2D(image,at+duv).rgb;
      }
      c=mix(c,defocus/11.,unfocused*.96);
    }
  }
  return c;
}
float heightAt(vec2 at){return texture2D(rain,at).r;}
float lineDistance(vec2 p,vec2 a,vec2 b) {
  vec2 ab=b-a;
  return length(p-a-ab*sat(dot(p-a,ab)/dot(ab,ab)));
}
void main(){
  vec2 pos=vec2(tc.x,1.-tc.y)*frame;
  vec2 uv=tc;
  float rim=0., glass=0., gleam=0.;
  if(lens.z>.1) {
    vec2 q=(pos-lens.xy)/lens.z;
    q.y*=1.+press*.16;
    float r=length(q);
    glass=1.-smoothstep(.953,1.,r);
    rim=smoothstep(.64,.979,r)*glass;
    if(r<1.){
      uv-=vec2(q.x,-q.y)*(.26+.37*pow(r,5.))*lens.z/frame;
      gleam=pow(sat(1.-abs(r-.87)*8.),4.)*max(0.,-q.y-q.x*.6);
    }
  }
  float lx=mix(leftEdge.x,leftEdge.z,(tc.y-leftEdge.y)/max(.01,leftEdge.w-leftEdge.y));
  float rx=mix(rightEdge.x,rightEdge.z,(tc.y-rightEdge.y)/max(.01,rightEdge.w-rightEdge.y));
  float windshield=driver<.5?1.:smoothstep(lx-.015,lx+.008,tc.x)*(1.-smoothstep(rx-.008,rx+.015,tc.x));
  float h=heightAt(uv)*windshield;
  vec3 color=focus(uv);
  vec3 bloom=texture2D(bloomTex,uv).rgb;
  color+=bloom*(.145+.053*uHero);
  if(h>.009 && amount>.0 && glass<.97){
    vec2 dx=vec2(panePixel.x,0.),dy=vec2(0.,panePixel.y);
    vec2 slope=vec2(heightAt(uv-dx)-heightAt(uv+dx),heightAt(uv-dy)-heightAt(uv+dy));
    vec2 normal=normalize(slope+.00001);
    float radius=.63+min(2.,.22/(length(slope)+.06));
    vec2 through=uv-normal*vec2(.025*frame.y/frame.x,.034)*radius*sqrt(h);
    vec3 refracted=texture2D(image,through).rgb+texture2D(bloomTex,through).rgb*.48;
    float glint=pow(sat(dot(normal,vec2(-.44,.898))),8.)*(1.-smoothstep(.7,.95,h));
    float highlight=pow(sat(dot(normal,vec2(.63,-.78))),5.)*.16;
    float edge=1.-smoothstep(.09,.43,h);
    vec3 bead=refracted*(.79+.32*h)-edge*.09+glint*vec3(.38,.42,.46)+highlight;
    bead+=vec3(.038,.044,.057)*smoothstep(.52,.95,h);
    float a=smoothstep(.009,.235,h)*mix(.66,.32,uHero);
    color=mix(color,bead,a*amount*(1.-glass));
  }
  if (cabin>.5 && windshield>.5) {
    vec2 q=pos/frame;
    color+=vec3(1.,.412,.074)*(uRoof*.086+afterglow*.16)*
       (pow(sat(1.-abs(q.x-.18-q.y*.43)*13.),4.)+pow(sat(1.-abs(q.x-.82+q.y*.43)*13.),4.));
    // The last pair of ceiling strips slides out along the glass as our
    // eyes adapt. Keep the centre of the windscreen free of veiling glare.
    if(afterglow>.005){
      float span=abs(q.x-.5);
      float d=abs(span-(.43-.131*afterglow-.265*q.y));
      float halo=exp(-d*38.)*.3+exp(-d*147.);
      float mask=smoothstep(.12,.26,span)*(1.-smoothstep(.14,.52,q.y));
      color+=vec3(1.,.54,.145)*halo*mask*afterglow*.67;
    }
    vec2 axis=vec2(sin(blade.z),-cos(blade.z));
    vec2 a=blade.xy+axis*107.,b=blade.xy+axis*680.;
    float w=lineDistance(pos,a,b);
    vec2 base=blade.xy+vec2(42.,8.);
    float arm=lineDistance(pos,base,a+axis*243.);
    float bolt=lineDistance(pos,a+axis*209.,a+axis*270.);
    color=mix(color,vec3(.024,.031,.042),1.-smoothstep(4.,5.8,w));
    color=mix(color,vec3(.065,.078,.094),1.-smoothstep(6.,7.4,min(arm,bolt)));
    color+=vec3(.145,.162,.17)*(1.-smoothstep(.2,1.,abs(w-2.9)))*.42;
    color+=vec3(.074,.092,.114)*(1.-smoothstep(.1,2.,abs(w-7.)))*wiping;
  }
  // Thin veiling from the lens, not a global blue multiply. A narrow
  // warm shoulder retains the colour of illuminated windows and brake lamps.
  vec2 center=tc-.5;
  color+=vec3(.62,.69,.71)*rim*.23+gleam*.27;
  color+=vec3(.33,.379,.396)*wake*.165;
  color+=vec3(1.,.49,.135)*afterglow*.091;
  float y=lumaK(color);
  float warm=smoothstep(.28,1.02,y);
  color*=mix(vec3(.969,1.012,1.012),vec3(1.042,1.01,.956),warm);
  color=mix(vec3(lumaK(color)),color,.958);
  color=(color-.386)*1.064+.395;
  color=mix(color,vec3(.832)+.178*(1.-exp(-max(vec3(0.),color-.832)*6.6)),smoothstep(vec3(.799),vec3(.95),color));
  color=max(color,vec3(.019,.028,.038));
  color*=1.-(.235+.104*uHero)*dot(center,center);
  float plate=smoothstep(.045,.582,tc.x);
  float narrow=1.-smoothstep(.8,1.24,frame.x/frame.y);
  plate=mix(plate,1.-smoothstep(.34,.76,tc.y),narrow);
  color*=mix(1.,.58+.42*plate,uHero);
  color+=(hash(gl_FragCoord.xy+fract(uTime))-.5)*.011;
  gl_FragColor=vec4(color,1.);
}`

// A one-channel height field is cheaper to upload than a new RGBA canvas.
// Summing adjoining spherical caps also joins their normals at the waterline.
class HeightField {
  w = 1
  h = 1
  data: Uint8Array<ArrayBuffer> = new Uint8Array(1)
  map!: T.DataTexture
  constructor() {
    this.resize(1280, 720)
  }
  resize(w: number, h: number) {
    this.map?.dispose()
    const scale = Math.min(1, 864 / h, 1600 / w)
    this.w = Math.max(1, Math.round(w * scale))
    this.h = Math.max(1, Math.round(h * scale))
    this.data = new Uint8Array(this.w * this.h)
    this.map = new T.DataTexture(this.data, this.w, this.h, T.RedFormat)
    this.map.magFilter = this.map.minFilter = T.LinearFilter
    this.map.unpackAlignment = 1
    this.map.needsUpdate = true
  }
  stamp(d: Drop, scale: number, trail: boolean, clock: number) {
    const f = clamp((d.ttl - d.age) * 3) * clamp(d.age * 25 + 0.18)
    const s = Math.sin(clock * 16.9 + d.x * 1.37) * Math.min(0.29, d.r * 0.036)
    const x = (d.x + s) * scale,
      y = this.h - d.y * scale
    const rx = Math.max(1.06, d.r * scale * (0.78 + 0.26 * f))
    const ry = rx * (1.09 + 0.0034 * Math.abs(d.vy) + 0.017 * d.r)
    const lean = d.vx * 0.003
    const x0 = Math.max(0, Math.floor(x - rx * 1.45)),
      x1 = Math.min(this.w - 1, Math.ceil(x + rx * 1.45))
    const y0 = Math.max(0, Math.floor(y - ry)),
      y1 = Math.min(this.h - 1, Math.ceil(y + ry))
    const power = f * (trail ? 92 : 247) * Math.min(1, 0.24 + d.r * 0.33)
    for (let j = y0; j <= y1; j++) {
      const dy = (j - y) / ry,
        r2 = 1 - dy * dy
      if (r2 <= 0) continue
      for (let i = x0; i <= x1; i++) {
        const dx = (i - x) / rx + dy * lean,
          value = r2 - dx * dx
        if (value <= 0) continue
        const index = j * this.w + i
        this.data[index] = Math.min(255, this.data[index] + power * Math.sqrt(value))
      }
    }
  }
  draw(pane: Pane) {
    this.data.fill(0)
    for (const d of pane.trails) this.stamp(d, this.h / H, true, pane.clock)
    for (const d of pane.drops) this.stamp(d, this.h / H, false, pane.clock)
    this.map.needsUpdate = true
  }
}

export class Optics {
  pane = new Pane()
  field = new HeightField()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  main = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1) })
  horizontal = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  vertical = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  lens = new T.Vector4()
  pressed = 0
  blur: T.ShaderMaterial
  post: T.ShaderMaterial
  quad: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  private closed = false

  constructor(common: Common) {
    this.blur = new T.ShaderMaterial({
      uniforms: {
        axis: { value: new T.Vector2() },
        image: { value: this.main.texture },
        firstPass: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: screenVertex,
      fragmentShader: blurFragment,
    })
    this.post = new T.ShaderMaterial({
      uniforms: {
        ...common,
        image: { value: this.main.texture },
        depth: { value: this.main.depthTexture },
        pixel: { value: new T.Vector2() },
        panePixel: { value: new T.Vector2() },
        frame: { value: new T.Vector2() },
        rain: { value: this.field.map },
        bloomTex: { value: this.vertical.texture },
        lens: { value: this.lens },
        press: { value: 0 },
        blade: { value: new T.Vector4() },
        cabin: { value: 0 },
        driver: { value: 0 },
        leftEdge: { value: new T.Vector4() },
        rightEdge: { value: new T.Vector4() },
        wiping: { value: 0 },
        wake: { value: 0 },
        amount: { value: 1 },
        afterglow: { value: 0 },
      },
      depthWrite: false,
      depthTest: false,
      vertexShader: screenVertex,
      fragmentShader: finalFragment,
    })
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.post)
    this.quad.frustumCulled = false
  }
  reset() {
    this.closed = false
    this.pane.reset(this.pane.view, this.main.width / this.main.height)
    this.post.uniforms.afterglow.value = 0
    this.post.uniforms.press.value = 0
  }
  resize(w: number, h: number, quality: number) {
    const samples = quality === 2 ? 2 : 0
    if (this.main.samples !== samples) this.main.dispose()
    this.main.samples = samples
    this.main.setSize(w, h)
    this.horizontal.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
    this.vertical.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
    const u = this.post.uniforms
    u.pixel.value.set(1 / w, 1 / h)
    this.field.resize(w, h)
    u.rain.value = this.field.map
    u.panePixel.value.set(1 / this.field.w, 1 / this.field.h)
    u.frame.value.set((w / h) * H, H)
    if (Math.abs(this.pane.width / H - w / h) > 0.004) this.pane.reset(this.pane.view, w / h, !this.closed)
  }
  windshield(interior: T.Group | null, camera: T.PerspectiveCamera) {
    const u = this.post.uniforms
    u.driver.value = interior ? 1 : 0
    if (!interior) return
    for (const k of [-1, 1]) {
      const project = (v: number) =>
        pillarPoint(k, v)
          .applyMatrix4(interior.matrixWorld)
          .project(camera)
          .multiplyScalar(0.5)
          .addScalar(0.5)
      const a = project(0),
        b = project(1)
      const edge = k < 0 ? u.leftEdge : u.rightEdge
      edge.value.set(a.x, a.y, b.x, b.y)
    }
  }
  render(r: T.WebGLRenderer, race: Race, view: PaneView, spray: number, dt: number, dry = false) {
    const u = this.post.uniforms,
      pane = this.pane
    const inside = inTunnel(race.me.s)
    const h = this.main.height,
      w = this.main.width
    if (view !== pane.view || (pane.density && !pane.clock && pane.drops.length === 0))
      pane.reset(view, w / h, !inside)
    if (inside && !this.closed) u.afterglow.value = 0
    if (!inside && this.closed && race.phase === 'racing') u.afterglow.value = 1
    this.closed = inside
    u.afterglow.value = damp(u.afterglow.value, 0, 3.1, dt)
    if (this.lens.z > 0 && this.pressed > 0)
      pane.wipeSlider(this.lens.w, this.lens.y, this.lens.x, this.lens.z * 1.11)
    pane.update(dt, inside ? 0 : 1, race.me.speed, race.me.yawRate, inside ? 0 : spray)
    u.press.value = damp(u.press.value, this.pressed, 12, dt)
    u.wake.value = spray
    u.amount.value = dry || pane.density === 0 ? 0 : Math.min(1, pane.density + 0.22)
    u.blade.value.set(pane.wiper.x, pane.wiper.y, pane.wiper.a, 0)
    u.wiping.value = pane.cycle > 0 && pane.cycle < 0.81 ? 1 : 0
    u.cabin.value = view === 'glass' ? 1 : 0
    if (!dry) this.field.draw(pane)
    this.quad.material = this.blur
    this.blur.uniforms.image.value = this.main.texture
    this.blur.uniforms.axis.value.set(4 / w, 0)
    this.blur.uniforms.firstPass.value = 1
    r.setRenderTarget(this.horizontal)
    r.render(this.quad, this.camera)
    this.blur.uniforms.image.value = this.horizontal.texture
    this.blur.uniforms.axis.value.set(0, 4 / h)
    this.blur.uniforms.firstPass.value = 0
    r.setRenderTarget(this.vertical)
    r.render(this.quad, this.camera)
    this.quad.material = this.post
    r.setRenderTarget(null)
    r.render(this.quad, this.camera)
  }
}

import * as T from 'three'
import { randomStream, smooth, wrap } from '../math'
import { ENTRY, EXIT, LENGTH } from '../simulation/track'
import { V } from './geometry'

export const frequency = LENGTH / 96

// Tileable fractal noise in red and green, independent fine grain in blue and alpha.
function noiseMap() {
  const rand = randomStream(4191),
    size = 512
  const pixels = new Uint8Array(size * size * 4)
  const values = Float32Array.from({ length: size * size }, rand)
  const val = (x: number, y: number) => values[wrap(y, size) * size + wrap(x, size)]
  const noise = (x: number, y: number, scale: number) => {
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = smooth(0, 1, x - i),
      b = smooth(0, 1, y - j)
    return (
      (1 - b) * ((1 - a) * val(i % scale, j % scale) + a * val((i + 1) % scale, j % scale)) +
      b * ((1 - a) * val(i % scale, (j + 1) % scale) + a * val((i + 1) % scale, (j + 1) % scale))
    )
  }
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) / size,
      y = (i >> 9) / size
    let f = 0,
      g = 0
    for (let j = 0; j < 7; j++) {
      const scale = 5 << j,
        amp = 0.466 * Math.pow(0.54, j)
      f += amp * noise(x * scale, y * scale, scale)
      g += amp * noise((x + 0.472) * scale, (y + 0.268) * scale, scale)
    }
    pixels[4 * i] = Math.round(255 * f)
    pixels[4 * i + 1] = Math.round(255 * g)
    pixels[4 * i + 2] = rand() * 256
    pixels[4 * i + 3] = rand() * 256
  }
  const tex = new T.DataTexture(pixels, size, size)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
export function commonUniforms() {
  return {
    uTime: { value: 0 },
    uRoof: { value: 0 },
    uNoise: { value: noiseMap() },
    uFocus: { value: V() },
    uHead: { value: V() },
    uSpeed: { value: 0 },
    uHero: { value: 1 },
    uQuality: { value: 1 },
  }
}
export type Common = ReturnType<typeof commonUniforms>
export const shared = /* glsl */ `
uniform float uTime, uRoof, uSpeed, uHero, uQuality;
uniform vec3 uFocus, uHead;
uniform sampler2D uNoise;
const float roadLength = ${LENGTH.toFixed(5)};
const float lamps = ${frequency.toFixed(5)};
const float entry = ${ENTRY.toFixed(5)};
const float exitS = ${EXIT.toFixed(5)};
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float hash(vec2 p) {
  vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float roofAt(vec3 p) {
  return smoothstep(538.,542.,p.x)*(1.-smoothstep(559.,563.,p.x))*
    smoothstep(-487.,-471.,p.z)*(1.-smoothstep(-284.,-267.,p.z));
}
// North Quay is photographed just before sunrise: cold high cloud, a thin
// break near the east horizon, and a warm reflection that changes with heading.
vec3 dawnVector() { return normalize(vec3(-.29,.059,-.958)); }
vec3 horizon(vec3 ray) {
  float east=pow(sat(.5+.5*dot(ray,dawnVector())),6.);
  float band=exp(-abs(ray.y-.035)*8.5);
  vec3 coast=mix(vec3(.55,.632,.674),vec3(.853,.787,.691),east);
  return coast+vec3(.141,.048,.007)*east*band;
}
vec3 haze(vec3 c, vec3 p) {
  vec3 dir=p-cameraPosition;
  float dist=max(length(dir),.001);
  vec3 ray=dir/dist;
  vec3 fog=mix(horizon(ray),vec3(.259,.34,.433),smoothstep(8.,125.,p.y));
  float mist=(1.-smoothstep(-.6,4.,p.y));
  // Distinct near/mid/far planes rather than a uniform blue veil.
  float amount=1.-exp(-pow(max(.0,dist-5.)*(.0046+.0008*mist),1.34));
  float indoor=uRoof*roofAt(p);
  amount*=1.-.59*indoor;
  fog=mix(fog,vec3(.676,.411,.224),indoor);
  return mix(c,fog,amount);
}
float beams(vec3 p) {
  vec3 d=p-uFocus;
  float z=dot(d,uHead);
  float x=dot(d,vec3(-uHead.z,0.,uHead.x));
  return smoothstep(1.2,3.4,z)*(1.-smoothstep(8.,48.,z))*
    (1.-smoothstep(.55,1.,abs(x)/(1.8+.35*z)))*(1.-smoothstep(1.1,2.8,d.y));
}
`
export const vertex = /* glsl */ `
attribute vec3 tint;
attribute float style;
varying vec3 p,N,C;
varying float kind;
varying vec2 tex;
varying vec3 local;
void main() {
  p=(modelMatrix*vec4(position,1.)).xyz;
  N=normalize(mat3(modelMatrix)*normal);
  C=tint;
  kind=style;
  tex=uv;
  local=position;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
export const attrs = /* glsl */ `
varying vec3 p,N,C;
varying float kind;
varying vec2 tex;
varying vec3 local;
`
export function sky(uniforms: Common) {
  const m = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
    varying vec3 dir;
    void main() {
      dir=position;
      gl_Position=(projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.)).xyww;
    }`,
    fragmentShader:
      shared +
      `
    varying vec3 dir;
    void main() {
      vec3 ray=normalize(dir);
      float h=max(0.,ray.y);
      vec3 sunDir=dawnVector();
      float east=sat(dot(ray,sunDir));
      // Layered banks at different altitudes and wind speeds. The warped
      // projection keeps fine stratus near the horizon, broad folds overhead.
      vec2 wind=vec2(uTime*.00048,uTime*.000125);
      vec2 st=ray.xz*(.074/(.115+h));
      vec2 base=texture2D(uNoise,st+wind).rg;
      vec2 high=texture2D(uNoise,st*1.95+base.gr*.082-wind*.35).gr-.5;
      vec2 thin=texture2D(uNoise,st*vec2(2.27,3.95)+high*.104+wind*1.62).rg-.5;
      float density=base.r+.45*high.x+.17*thin.r+.09*thin.g;
      float deep=smoothstep(.319,.745,density);
      float circle=pow(east,35.);
      float ice=exp(-h*3.5);
      vec3 zenith=mix(vec3(.145,.226,.321),vec3(.55,.651,.717),ice);
      vec3 cloud=mix(vec3(.584,.664,.707),vec3(.124,.186,.263),deep);
      cloud+=.079*high.y+.074*thin.g;
      cloud+=vec3(.153,.099,.047)*pow(east,5.)*smoothstep(.22,.57,base.g)*(1.-deep*.66);
      float shelf=smoothstep(.115,.225,h+high.x*.15+thin.y*.126);
      vec3 c=mix(horizon(ray),zenith,1.-exp(-h*6.5));
      c=mix(c,cloud,shelf*.92);
      float streaks=smoothstep(.019,.154,h)*exp(-4.2*h)*(.88+.22*thin.g);
      c+=vec3(.055,.037,.022)*(thin.y*3.+high.y)*streaks;
      float slit=(1.-smoothstep(.075,.149,h+high.y*.13+thin.r*.041))*circle;
      c+=vec3(.133,.095,.062)*slit;
      c+=vec3(.12,.13,.139)*pow(east,387.)*(1.-shelf*.89);
      c+=vec3(.137,.156,.162)*pow(east,4900.)*(1.-shelf);
      c=mix(c,vec3(.236,.293,.326),smoothstep(.008,.148,-ray.y));
      gl_FragColor=vec4(c,1.);
    }`,
  })
  const mesh = new T.Mesh(new T.SphereGeometry(1, 32, 16), m)
  mesh.frustumCulled = false
  mesh.renderOrder = 100
  return mesh
}

export function portMaterial(uniforms: Common, signs: T.Texture) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...uniforms, signs: { value: signs } },
    vertexShader: vertex,
    fragmentShader:
      shared +
      attrs +
      `
    uniform sampler2D signs;
    void main(){
      vec3 n=normalize(N);
      vec3 c = C;
      float f = abs(dot(n,normalize(vec3(.35,.88,-.42))));
      vec3 viewDir=normalize(cameraPosition-p);
      float faceUp=sat(n.y*.5+.5);
      float eastKey=sat(dot(n,normalize(vec3(-.26,.36,-.88))));
      float fresnel=pow(1.-sat(abs(dot(n,viewDir))),3.);
      vec3 diffuse=vec3(.636,.723,.79)*(.63+.23*f+.22*faceUp)+vec3(.19,.128,.074)*eastKey;
      // Continuous soft contact at the ground and darker underside of steelwork.
      diffuse*=.8+.2*smoothstep(-.12,1.25,p.y);
      float indoors=roofAt(p);
      float facing=step(.7,abs(n.x));
      vec2 wall=vec2(mix(p.x,p.z,facing),p.y);
      if (abs(n.y)>.7) wall=p.xz;
      float grain=texture2D(uNoise,wall*.031).r-.5;
      float micro=texture2D(uNoise,wall*.305).b-.5;
      if(kind<.5) { // steel
        c*=diffuse+grain*.2+micro*.08;
        vec2 stainCoord=wall*vec2(.277,.034);
        float oxide=smoothstep(.56,.79,texture2D(uNoise,stainCoord).r+.12*micro+.09*sin(p.y*.816));
        c=mix(c,vec3(.416,.245,.152)*(.83+grain),oxide*.53);
        c+=vec3(.112,.138,.155)*fresnel*(.8+grain)+vec3(.16,.13,.10)*pow(sat(dot(reflect(-viewDir,n),dawnVector())),32.);
      } else if(kind<1.5) { // luminous strips and beacons
        c*=1.07;
      } else if(kind<2.5) { // concrete
        c*=diffuse+.34*grain+.12*micro;
        c*=.77+.23*smoothstep(.0,.1,abs(fract(wall.x/3.)-.5));
        c*=.66+.34*smoothstep(0.,.48,tex.y);
        float streak=smoothstep(.39,.89,texture2D(uNoise,wall*vec2(.149,.014)).r+.18*grain);
        c*=1.-.288*streak;
        float shine=pow(1.-abs(dot(n,normalize(cameraPosition-p))),5.);
        c+=vec3(.052,.083,.106)*shine*(.97+micro)*(.66+.61*streak);
      } else if(kind<3.5) { // harbour buildings
        vec2 win=wall/vec2(2.9,3.9);
        vec2 cell=fract(win);
        float id=hash(floor(win));
        c*=diffuse*(.75+grain*.7);
        float pane=step(.76,abs(cell.x-.5)*2.)+step(.52,abs(cell.y-.5)*2.);
        if(pane<.5 && abs(n.y)<.4) {
          c=c*.42+vec3(.033,.053,.072)+fresnel*.063;
          if(id>.81) c+=mix(vec3(.39,.54,.58),vec3(1.,.77,.48),hash(floor(win*.22)))*(.23+.46*id);
        }
      } else if(kind<4.5) { // corrugated steel
        c*=diffuse*(.93+grain*.65+micro*.12+.13*smoothstep(.0,.4,sin(wall.x*23.)));
        c*=.55+.45*smoothstep(0.,.35,tex.y);
      } else if(kind<5.5) { // tunnel cladding
        float row=fract(p.z/2.);
        float glow=pow(max(0.,1.-abs(sin(p.z*.314159))),1.5);
        vec3 orange=vec3(1.,.652,.308);
        c*=mix(diffuse,(.57+glow*.7)*orange,indoors);
        c+=indoors*orange*(.08+.16*glow);
        c*=.86+grain*.28+micro*.11;
        c*=.78+.22*smoothstep(0.,.035,min(row,1.-row));
      } else if(kind<6.5) { // retroreflective paint
        c*=.81+.12*f;
      } else if(kind<7.5 || kind>11.5) {
        float row=kind<7.5 ? 0. : kind-11.;
        c=texture2D(signs,vec2(tex.x,1.-(row+1.-tex.y)/8.)).rgb;
      } else if(kind<8.5) {
        c*=mix(.38,1.55,smoothstep(.25,.95,sin(uTime*3.+p.x)));
      } else if(kind<9.5) {
        vec2 swell=wall*vec2(.012,.082)+vec2(uTime*.009,-uTime*.021);
        vec2 crest=texture2D(uNoise,swell).rg-.5;
        float foam=texture2D(uNoise,swell*3.6+crest*.36+uTime*.012).r;
        float fres=pow(1.-abs(normalize(cameraPosition-p).y),4.);
        c*=diffuse*.64+crest.x*.4;
        c+=vec3(.14,.255,.338)*(.51+crest.y*.72)*(1.+fres*.46);
        c+=vec3(.14,.19,.21)*smoothstep(.52,.92,foam+crest.x*.29);
        float wake=smoothstep(.46,.87,C.r)*smoothstep(.397,.782,foam+crest.x*.48);
        c+=vec3(.245,.31,.361)*wake;
        float glitter=pow(sat(crest.y*2.91+crest.x*.69),4.);
        c+=glitter*vec3(.28,.34,.413)*fres;
      } else { // chevron
        float a=abs(tex.y-.5)*.9;
        float dir=kind>10.5?1.:-1.;
        float u=fract(.5+dir*(tex.x-.5)*3.);
        c=mix(vec3(.052,.067,.08), C,1.-smoothstep(.175,.2,abs(u-.72+a)));
      }
      if(abs(kind-1.)>.4 && kind<7.5) {
        c+=vec3(.21,.262,.29)*beams(p);
        float lamp=pow(max(0.,1.-distance(p,uFocus)/7.),2.);
        c+=vec3(.07,.077,.082)*lamp;
      }
      c=haze(c,p);
      if(abs(kind-1.)<.4 || abs(kind-8.)<.4) c+=C*.25*(1.-smoothstep(65.,225.,length(p-cameraPosition)));
      gl_FragColor=vec4(c,1.);
    }`,
  })
}

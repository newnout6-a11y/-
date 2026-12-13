import * as T from 'three'
import { randomStream } from '../math'
import { attrs, shared, vertex, type Common } from './atmosphere'
import { rgb, texture } from './geometry'

export function detailing(plate: string, name = 'ВОЛНА') {
  return texture(1024, 512, (c) => {
    c.fillStyle = '#11171c'
    c.fillRect(0, 0, 1024, 256)
    c.strokeStyle = '#4c5a63'
    c.lineWidth = 8
    c.strokeRect(8, 8, 1008, 240)
    c.fillStyle = '#f1f4eb'
    c.textAlign = 'center'
    c.font = 'bold 193px Arial'
    c.fillText(plate, 395, 195, 716)
    c.fillRect(784, 10, 6, 232)
    c.font = 'bold 148px Arial'
    c.fillText('51', 896, 147)
    c.font = 'bold 44px Arial'
    c.fillText('ПОРТ', 895, 214)
    for (const x of [42, 980]) {
      c.fillStyle = '#687480'
      c.beginPath()
      c.arc(x, 128, 9, 0, Math.PI * 2)
      c.fill()
    }
    c.fillStyle = '#11151b'
    c.fillRect(0, 256, 1024, 256)
    c.fillStyle = '#bac6ce'
    c.font = 'bold 114px Arial'
    c.fillText(name.split('').join('  '), 512, 421, 974)
  })
}
export function beads() {
  const size = 1024
  const rand = randomStream(90210)
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) data[i * 4] = data[i * 4 + 1] = 128
  for (let i = 0; i < 30000; i++) {
    const x = rand() * size,
      y = rand() * size,
      r = 0.48 + Math.pow(rand(), 5) * 2.86,
      h = r * (1 + rand() * 0.51)
    for (let j = Math.floor(y - h); j <= y + h; j++)
      for (let k = Math.floor(x - r); k <= x + r; k++) {
        const dx = (k - x) / r,
          dy = (j - y) / h
        const d = dx * dx + dy * dy
        if (d > 1) continue
        const idx = 4 * (((j + size) % size) * size + ((k + size) % size))
        data[idx] = 128 + dx * 117
        data[idx + 1] = 128 + dy * 117
        data[idx + 2] = (1 - d) * 255
        data[idx + 3] = 205 + rand() * 49
      }
  }
  const tex = new T.DataTexture(data, size, size)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.anisotropy = 4
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export function paint(common: Common, env: T.Texture, drops: T.Texture, badge: T.Texture, color: number) {
  return new T.ShaderMaterial({
    uniforms: {
      ...common,
      environment: { value: env },
      beads: { value: drops },
      badge: { value: badge },
      lacquer: { value: rgb(color) },
      brake: { value: 0 },
      ghost: { value: 0 },
      indoors: { value: 0 },
      ownS: { value: 0 },
      clearcoat: { value: 1 },
      wheelTint: { value: rgb(0x87959e) },
      dry: { value: 0 },
    },
    side: T.DoubleSide,
    vertexShader: vertex,
    fragmentShader:
      shared +
      attrs +
      `
    uniform samplerCube environment;
    uniform sampler2D beads, badge;
    uniform vec3 lacquer;
    uniform float brake, ghost, indoors, ownS, clearcoat, dry;
    uniform vec3 wheelTint;
    vec3 environmentColor(vec3 r) {
      vec3 sky=textureCube(environment,r).rgb;
      float line=1.-smoothstep(-.21,.026,r.y);
      vec3 floorC=vec3(.066,.081,.114)+.054*max(0.,r.z);
      sky=mix(sky,floorC,line);
      return sky;
    }
    void main(){
      vec3 e=normalize(cameraPosition-p),n=normalize(N);
      if(dot(n,e)<0.)n=-n;
      float ndv=max(.001,dot(n,e));
      float fres=.038+.962*pow(1.-ndv,5.);
      float distanceToEye=length(cameraPosition-p);
      vec3 ref=reflect(-e,n);
      vec3 env=environmentColor(ref);
      vec3 c=C;
      float top=sat(n.y*.5+.5);
      float side=abs(n.x);
      float key=sat(dot(n,normalize(vec3(-.62,.89,-.42))));
      float rim=sat(dot(n,normalize(vec3(.52,.38,-.64))));
      vec3 warm=vec3(1.,.50,.16);
      float roofLight=(.56+.42*cos(p.z*.628))*indoors;
      float sideLight=.5+.5*cos(ownS*.11);
      float bounce= .18+(1.-smoothstep(.15,.84,local.y))*.3;
      vec3 ambient=mix(vec3(.61,.71,.803),vec3(.873,.52,.248),indoors);
      float lampSpec=pow(sat(dot(ref,normalize(vec3(-.3,.56,-.72)))),65.);
      float rearFlash=pow(sat(dot(ref,normalize(vec3(.64,.25,.71)))),115.);
      float strip=pow(sat(1.-abs(ref.y-.175)*4.5),3.);
      if(kind<.5 || (kind>1.5 && kind<2.5)) {
        bool glass=kind>1.5;
        float shoulder=pow(sat(1.-abs(ref.y-.48)*1.6),4.);
        float occ= .46+.54*smoothstep(.095,.63,local.y);
        float light=.18+.59*top*top+.209*key+.11*rim+.057*side;
        light+=.095*sideLight+.21*roofLight;
        vec3 base=lacquer*ambient*light*occ;
        vec3 sheen=vec3(.76,.86,1.)*(.18*shoulder+.22*strip+.08*fres);
        float lum=dot(lacquer,vec3(.22,.67,.11));
        float coat=clearcoat*(.12+.22*(1.-lum)+.63*fres);
        vec3 flake=base*texture2D(uNoise,local.xz*2.+local.y*.17).b*.024*clearcoat;
        c=base*(1.-fres*.47)+env*coat+sheen*clearcoat+flake;
        c+=pow(sat(dot(n,normalize(vec3(-.67,.274,.64)))),18.)*.076*clearcoat;
        c+=vec3(.026,.04,.058)*(1.-clearcoat)*top;
        c=mix(c,vec3(.83)+.16*(1.-exp(-max(c-.83,vec3(0.))*4.1)),smoothstep(.78,1.1,c));
        c+=vec3(1.,.82,.62)*(.74*lampSpec+.63*rearFlash)*(.4+.6*sideLight)*clearcoat;
        if(glass) {
          c=vec3(.028,.055,.073)+env*(.33+.47*fres)+sheen*.19;
          c+=.18*warm*roofLight*(.32+fres);
          c*=.62+.38*smoothstep(.0,.045,min(tex.y,1.-tex.y));
          if(local.z>.44&&abs(n.y)>.51) {
            float trace=1.-smoothstep(.012,.026,abs(fract(tex.y*13.)-.5));
            c+=trace*.048;
          }
        }
        c+=warm*indoors*pow(sat(1.-abs(abs(ref.x)-.62)*4.),4.)*(.13+.4*roofLight);
        float taillight=smoothstep(1.94,2.15,local.z)*exp(-abs(local.y-.804)*14.);
        c+=vec3(.45,.022,.002)*taillight*(.5+brake*.6);
        if(distanceToEye<8. && uQuality>.25) {
          vec2 wetUV=local.xz;
          if(abs(n.y)<.48) wetUV=vec2(local.z+local.x,local.y);
          vec4 water=texture2D(beads,wetUV*.48);
          vec2 slope=(water.rg-.5)*2.;
          float mask=(1.-dry)*smoothstep(.16,.86,water.a)*(1.-smoothstep(3.5,8.,distanceToEye));
          vec3 q=normalize(ref+vec3(slope.x,slope.y,water.b)*.82);
          vec3 world=environmentColor(q);
          float glint=pow(max(0.,1.-length(slope-vec2(.31,.47))),4.);
          vec3 bead=world*.44+c*.4+glint*.95+max(0.,-.21*slope.y);
          c=mix(c,bead,mask*.86);
        }
      } else if(kind<1.5) { // black trim
        c=C*(.49+.35*top)+env*(.082+fres*.34)+.047*strip;
      } else if(kind<3.5) { // machined alloy
        c=C*(.19+.34*top+.19*key)+env*(.37+.39*fres)+strip*.29+lampSpec*.6;
        if(abs(local.x)<.19 && length(local.yz)<.34)c*=.18+wheelTint*1.49;
      } else if(kind<4.5) { // tyre
        float band=abs(sin(local.x*87.));
        float tread=smoothstep(.82,.98,abs(cos(atan(local.y,local.z)*31.+abs(local.x)*30.)));
        c=C*(.57+.32*top+.14*key)*(.72+.28*band)+.052*env+.052*fres;
        c*=1.-tread*.38*(1.-abs(n.x));
      } else if(kind<5.5) { // tail lens
        c=vec3(.23+.34*brake,.009,.012)+env*.18+vec3(.31,.027,.025)*strip+vec3(.14,.016,.008)*pow(abs(sin(local.x*314.+local.y*49.)),6.);
      } else if(kind<6.5) { // LED light guides
        c=C*(.82+.18*brake)+vec3(.118,.018,.016)+brake*vec3(.22,.255,.141)+.103*pow(sat(dot(n,e)),5.);
      } else if(kind<7.5) { // headlamp
        c=vec3(.88,.957,1.);
      } else if(kind<8.5) { // diffuser grille
        vec2 cell = local.xy*76.;
        cell.x+=.5*mod(floor(cell.y),2.);
        float grid=smoothstep(.31,.48,length(fract(cell)-.5));
        c=C*.24+grid*vec3(.068,.076,.081);
      } else if(kind<9.5) {
        c=texture2D(badge,vec2(tex.x,.5+.5*tex.y)).rgb*(.65+.35*top);
      } else if(kind<10.5) {
        c=texture2D(badge,vec2(tex.x,.5*tex.y)).rgb+env*.11;
      } else {
        c=C*(.45+.27*top+.24*key)+bounce*.04;
      }
      if(kind<4.5)c+=warm*(roofLight*.06+.09*indoors);
      if(ghost>.5) {
        c=mix(vec3(.19,.873,.98),c,.36)+fres*.48;
        gl_FragColor=vec4(haze(c,p),.132+.25*fres);
      } else {
       float opacity=kind>1.5&&kind<2.5?clamp(.37+.56*fres,.36,.88):1.;
       gl_FragColor=vec4(haze(c,p),opacity);
      }
    }`,
  })
}

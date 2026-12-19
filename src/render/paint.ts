import * as T from 'three'
import { randomStream } from '../math'
import { attrs, shared, vertex, type Common } from './atmosphere'
import { rgb, texture } from './geometry'

export function detailing(plate: string, name = 'KESTREL S') {
  return texture(1024, 512, (c) => {
    c.fillStyle = '#dae0dc'
    c.fillRect(0, 0, 1024, 256)
    c.strokeStyle = '#181f22'
    c.lineWidth = 8
    c.strokeRect(8, 8, 1008, 240)
    c.fillStyle = '#202327'
    c.textAlign = 'center'
    c.font = 'bold 198px "Barlow Condensed", Arial'
    c.fillText(plate, 522, 198, 798)
    c.fillStyle = '#db8d35'
    c.fillRect(17, 18, 42, 220)
    for (const x of [42, 980]) {
      c.fillStyle = '#687480'
      c.beginPath()
      c.arc(x, 128, 9, 0, Math.PI * 2)
      c.fill()
    }
    c.fillStyle = '#0a0f13'
    c.fillRect(0, 256, 1024, 256)
    c.fillStyle = '#b8c3c0'
    c.font = 'bold 95px Arial'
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
        float light=.205+.565*top*top+.174*key+.12*rim+.043*side;
        light+=.095*sideLight+.21*roofLight;
        vec3 base=pow(lacquer,vec3(1.17))*ambient*light*occ;
        float edgeBand=exp(-abs(ref.y-.126)*19.)+exp(-abs(ref.y-.51)*23.)*.64;
        float doorBand=exp(-abs(ref.y+.21)*12.)*.38;
        float softbox=(.26+.74*pow(abs(ref.x),.75))*(.04+.91*edgeBand+.16*doorBand);
        vec3 shape=vec3(.95,.968,.99)*softbox*(dry>.5?.16:.099);
        vec3 warmedge=vec3(1.,.7,.42)*exp(-abs(ref.y-.072)*35.)*sat(.45-.7*ref.z)*.09;
        vec3 sheen=vec3(.76,.86,1.)*(.18*shoulder+.22*strip+.08*fres);
        float lum=dot(lacquer,vec3(.22,.67,.11));
        float coat=clearcoat*(.096+.16*(1.-lum)+.48*fres);
        vec3 flake=base*texture2D(uNoise,local.xz*2.+local.y*.17).b*.024*clearcoat;
        c=base*(1.-fres*.36)+env*coat+(shape+warmedge+sheen*.66)*clearcoat+flake;
        c*=1.-.13*exp(-abs(local.y-.15)*7.);
        c+=vec3(.86,.88,1.)*.039*sat(n.y+.3)*pow(1.-ndv,2.5);
        c+=pow(sat(dot(n,normalize(vec3(-.67,.274,.64)))),18.)*.076*clearcoat;
        c+=vec3(.026,.04,.058)*(1.-clearcoat)*top;
        c=mix(c,vec3(.83)+.16*(1.-exp(-max(c-.83,vec3(0.))*4.1)),smoothstep(.78,1.1,c));
        c+=vec3(1.,.82,.62)*(.42*lampSpec+.38*rearFlash)*(.32+.55*sideLight)*clearcoat;
        if(glass) {
          c=vec3(.017,.031,.038)+env*(.27+.38*fres)+sheen*.22;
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
          c=mix(c,bead,mask*.58);
        }
      } else if(kind<1.5) { // black trim
        c=C*(.49+.35*top)+env*(.082+fres*.34)+.047*strip;
      } else if(kind<3.5) { // machined alloy
        c=C*(.16+.34*top+.19*key)+env*(.28+.26*fres)+strip*.23+lampSpec*.36;
        if(abs(local.x)<.19 && length(local.yz)<.34){
          // Dark, deep barrel against bright, diagonally milled spoke faces.
          float axle=abs(n.x);
          float face=smoothstep(.25,.91,axle);
          float polish=pow(sat(1.-abs(ref.y-.14)*2.),4.);
          vec3 reflectance=C*(.124+.55*face+.11*key+.066*top);
          c=(reflectance+env*(.109+.225*fres)+.186*polish+.067*strip)*(.06+1.25*wheelTint);
          c*=.64+.36*smoothstep(.031,.093,local.x);
        }
      } else if(kind<4.5) { // tyre
        float band=abs(sin(local.x*87.));
        float tread=smoothstep(.82,.98,abs(cos(atan(local.y,local.z)*31.+abs(local.x)*30.)));
        c=C*(.57+.32*top+.14*key)*(.72+.28*band)+.052*env+.052*fres;
        c*=1.-tread*.38*(1.-abs(n.x));
      } else if(kind<5.5) { // tail lens
        c=vec3(.176+.245*brake,.009,.012)+env*.096+vec3(.22,.014,.012)*strip+vec3(.083,.012,.004)*pow(abs(sin(local.x*221.+local.y*31.)),6.);
      } else if(kind<6.5) { // LED light guides
        c=C*(.85+.22*brake)+vec3(.117,.01,.004)+brake*vec3(.147,.21,.076)+.042*pow(sat(dot(n,e)),5.);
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
        c=texture2D(badge,vec2(tex.x,.5*tex.y)).rgb+env*.065;
      } else if(kind>11.5 && kind<12.5) {
        c=C*(.35+.26*top)+.013*env+.016*fres;
      } else if(kind<13.5 && kind>12.5) {
        float radius=length(local.yz),a=atan(local.z,local.y);
        float steel=.75+.20*sin(radius*917.)+.035*sin(radius*1481.);
        float dots=abs(fract(a*4.775+radius*3.)-.5);
        float bands=min(abs(radius-.183),abs(radius-.158))/.008;
        float hole=smoothstep(.46,1.,length(vec2(dots*6.,bands)));
        float groove=1.-.31*smoothstep(.185,.211,radius);
        c=(vec3(.103,.111,.119)*steel+env*.028+.023*strip)*(.18+.82*hole)*groove;
      } else if(kind>13.5 && kind<14.5) {
        c=C*(.62+.236*top+.27*key)+.052*env;
      } else if(kind>14.5 && kind<15.5) {
        c=C*.34+env*(.086+.13*fres)+.044*strip;
      } else if(kind>15.5 && kind<16.5) {
        vec2 fibers=vec2(local.x+local.z,local.y+local.z);
        float w=.5+.5*cos(dot(fibers,vec2(425.,-320.)));
        c=C*(.26+.34*top+.039*w)+env*(.11+.20*fres)+strip*.067;
      } else {
        c=C*(.45+.27*top+.24*key)+bounce*.04;
      }
      if(kind<4.5)c+=warm*(roofLight*.06+.09*indoors);
      if(ghost>.5) {
        c=mix(vec3(.19,.873,.98),c,.36)+fres*.48;
        gl_FragColor=vec4(haze(c,p),.132+.25*fres);
      } else {
       float opacity=kind>1.5&&kind<2.5?clamp(.61+.34*fres,.60,.95):1.;
       gl_FragColor=vec4(haze(c,p),opacity);
      }
    }`,
  })
}

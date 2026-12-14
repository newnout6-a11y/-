import * as T from 'three'
import { MAX_CARS } from '../simulation/entry'
import { courses } from '../simulation/events'
import { HALF, HAIRPIN, LENGTH, water } from '../simulation/track'
import { at } from './geometry'
import { shared, type Common } from './atmosphere'

function waterTexture() {
  const w = 64,
    h = 4096,
    data = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      data[y * w + x] = Math.round(255 * water(((y + 0.5) * LENGTH) / h, (((x + 0.5) / w) * 2 - 1) * HALF))
    }
  const map = new T.DataTexture(data, w, h, T.RedFormat)
  map.wrapT = T.RepeatWrapping
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

export function asphalt(uniforms: Common, mirror: T.Texture) {
  const traffic = Array.from({ length: MAX_CARS }, () => new T.Vector4(0, 0, 0, -1))
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      ...uniforms,
      mirror: { value: mirror },
      moisture: { value: waterTexture() },
      cars: { value: traffic },
      heroIndex: { value: 0 },
      sprint: { value: false },
    },
    vertexShader: `
    varying vec3 p;
    varying vec2 st;
    varying vec4 clip;
    void main(){
      p=position;
      st=uv;
      clip=projectionMatrix*viewMatrix*vec4(position,1.);
      gl_Position=clip;
    }`,
    fragmentShader:
      shared +
      `
    varying vec3 p;
    varying vec2 st;
    varying vec4 clip;
    uniform sampler2D mirror,moisture;
    uniform vec4 cars[${MAX_CARS}];
    uniform int heroIndex;
    uniform bool sprint;
    float strip(float x,float width,float aa){
      return 1.-smoothstep(width-aa,width+aa,abs(x));
    }
    void main() {
      float s=st.y, x=st.x, d=abs(x), dist=length(p-cameraPosition);
      float wet=texture2D(moisture,vec2(x/16.5+.5,s/roadLength)).r;
      float t=smoothstep(entry-1.,entry+13.,s)*(1.-smoothstep(exitS-12.,exitS+4.,s));
      vec3 look=normalize(p-cameraPosition);
      float grazing=pow(1.-sat(abs(look.y)),3.4);
      vec4 rough=texture2D(uNoise,st*vec2(.16,.22));
      vec4 grit=texture2D(uNoise,st*vec2(.57,.65));
      vec4 stains=texture2D(uNoise,st*vec2(.042,.022));
      float ripple=texture2D(uNoise,st.yx*vec2(.23,.089)+vec2(uTime*.025,0.)).g;
      float blotch=stains.r-.5;
      float stone=grit.a-.5+(rough.b-.5)*.37;
      float moistureValue=wet+blotch*.45+(rough.r-.5)*.21;
      float standing=smoothstep(.48,.68,moistureValue+.17*(stains.g-.5));
      float edge=1.-smoothstep(.0,.066,abs(moistureValue-.59));
      // Two vehicles' wheel paths, drifting towards the wet apex under braking.
      // These change the finish, never the physical depth sampled above.
      float arc=s-${HAIRPIN.toFixed(4)};
      float turn=smoothstep(-62.,31.,arc)*(1.-smoothstep(101.,189.,arc));
      float braking=smoothstep(-112.,-51.,arc)*(1.-smoothstep(11.,123.,arc));
      vec4 grain=texture2D(uNoise,vec2(x*.63,s*.028));
      float drift=.21*sin(s*.064)+.11*sin(s*.157);
      float lane=abs(x-drift-3.52*turn)-3.08;
      float tread=abs(abs(lane)-.84);
      float grooves=1.-smoothstep(.065,.437,tread+.17*(grain.g-.5));
      float film=sat(.34+moistureValue*.86+.13*standing-.11*grooves);
      vec3 c=mix(vec3(.141,.159,.171),vec3(.051,.063,.076),film);
      float dry=1.-standing*.87;
      c+=(stone*.106+blotch*.076+(rough.g-.5)*.081+(grain.r-.5)*.044)*dry;
      c*=1.-(.155+.31*braking)*grooves*dry;
      float aa=min(.17,fwidth(x)*.58+.003);
      float az=min(.35,fwidth(s)*.57+.002);
      // The longitudinal cold joint and occasional sawn-in repairs sit below
      // the traffic paint. Break up the sealant rather than painting black lines.
      float irregular=(rough.g-.5)*.039+(grain.g-.5)*.061;
      float joint=strip(x+.48+irregular,.024,aa);
      float block=floor(s/29.72);
      float roll=hash(vec2(block,8.));
      float cut=abs(x-sign(roll-.47)*(1.71+roll*3.2))-(.95+.61*roll);
      float end=abs(fract(s/29.72)*29.72-13.)-(1.5+3.3*roll);
      float repairZone=max(cut,end)+irregular;
      float mask=(1.-smoothstep(-aa,.09+aa,repairZone))*step(.53,roll);
      float seal=strip(repairZone,.031,mix(aa,az,step(cut,end)))*step(.53,roll);
      c*=1.-dry*(.177*mask+.37*max(joint,seal))*(1.-smoothstep(21.,93.,dist));
      c+=vec3(.018,.026,.028)*seal*grazing;
      float dash=step(.63,fract(s*273./roadLength));
      float line=max(strip(d-7.18,.10,aa),strip(d-7.46,.027,aa));
      line=max(line,strip(d,.076,aa)*dash);
      line=max(line,strip(d-6.82,.044,aa)*step(.96,fract(s*.22)));
      vec3 paint=vec3(.87,.89,.86);
      float start=sprint?s-${courses.docks.start.toFixed(1)}:mod(s+30.,roadLength)-30.;
      if(sprint && abs(start-${courses.docks.length.toFixed(1)})<.64){
        line=max(line,step(1.,mod(floor(x*2.5)+floor(start*2.5),2.)));
      }
      if(abs(start)<.55) {
        line=max(line,step(1.,mod(floor(x*2.)+floor(start*2.),2.)));
      }
      for(int i=0;i<${MAX_CARS};i++){
        float dx=abs(x-(i==0||i==2?2.2:-2.2));
        float dz=start-(-11.+float(i)*4.+2.45);
        line=max(line,strip(dz,.067,aa)*step(dx,1.28));
        line=max(line,strip(dx-1.22,.055,aa)*step(-1.05,dz)*step(dz,0.));
      }
      if(d>7.68) {
        // Precast shoulder and recessed storm drain. The closed tunnel has
        // its own continuous runoff channel; only the turn receives a kerb.
        float slab=abs(fract(s/2.57)-.5)*2.57;
        float gutter=strip(d-8.074,.117,aa);
        float grille=strip(fract(s*6.25)-.5,.25,min(.5,az*6.25));
        float grate=strip(slab,.413,az)*gutter;
        vec3 concrete=vec3(.235,.258,.268)*(.79+stone*.26+blotch*.35);
        c=mix(concrete,vec3(.095,.116,.13),gutter*.77);
        c*=1.-.75*grate*grille-.48*strip(slab,.022,az);
        float curb=smoothstep(-8.,12.,arc)*(1.-smoothstep(118.,146.,arc))*step(0.,x);
        vec3 kerb=mix(vec3(.08,.1,.12),vec3(.91,.676,.159),step(.5,fract(s*.32)));
        c=mix(c,kerb*(.89+stone*.41),curb);
        c*=1.-.37*smoothstep(7.72,8.26,d);
      }
      float chips=clamp(.79+stone*.65+blotch*.53+(rough.g-.5)*.48-.148*grooves,.09,1.);
      if(s>355.&&s<862.) {
        float joint=abs(mod(s-355.,24.)-12.);
        float lip=strip(joint-.086,.022,min(.059,fwidth(s)*.41));
        c*=1.-.54*strip(joint,.081,min(.115,fwidth(s)*.57));
        c+=vec3(.225,.245,.27)*lip;
      }
      float lit=beams(p);
      c=mix(c,paint*(.49+.19*grazing+.18*lit),line*chips);
      float z=mod(s+lamps,2.*lamps)-lamps;
      float l=mod(s+1.5*lamps,2.*lamps)-lamps;
      float pool=max(1./(1.+.027*(sq(z)+1.33*sq(x-5.4))),1./(1.+.027*(sq(l)+1.33*sq(x+5.4))));
      float tunnelLamp=pow(.5+.5*cos(p.z*.6283185),2.);
      vec3 light=vec3(1.,.676,.385);
      c*=mix(vec3(.87,1.,1.09)+light*.56*pool,vec3(1.13,.867,.611),t);
      c+=vec3(.14,.187,.21)*lit*(.74+stone*.74);
      c+=light*(.24*pool*(1.-t)+(.082+.061*tunnelLamp)*t)*(.55+stone*.65);
      // Mirror the current geometry. Ripples separate reflected edges into
      // short horizontal streaks and ruts change their width.
      vec2 tc=clip.xy/clip.w*vec2(.5,-.5)+.5;
      vec2 wave=(rough.rb-.5)*vec2(.024,.085)+(grit.ba-.5)*vec2(.011,.038);
      wave+=vec2(stains.r-.5,ripple-.5)*vec2(.018,.054);
      wave*=mix(1.,.21,standing)*(1.-smoothstep(19.,135.,dist));
      tc+=wave;
      vec3 ref=texture2D(mirror,tc).rgb;
      if (uQuality>.4) {
        vec2 shift=vec2(.002,.012)*(1.-standing*.83);
        ref=ref*.52+.24*(texture2D(mirror,tc+shift).rgb+texture2D(mirror,tc-shift).rgb);
      }
      float rf=(.116+.43*grazing+.35*standing)*film*(.86+stone*.33+.19*(grain.r-.5))*(1.-.77*line);
      rf*=1.-smoothstep(52.,179.,dist);
      c=mix(c,ref,rf);
      c+=vec3(.057,.122,.147)*standing+edge*vec3(.099,.137,.169)*grazing;
      float wetTrack=exp(-abs(entry-s)*.062)*grooves;
      c+=vec3(.111,.132,.168)*wetTrack*grazing*(.83+stone);
      c+=edge*vec3(.141,.19,.237)*smoothstep(.57,.948,wet)*(.8+rough.x*.42);
      // Ring wavelets of fresh impacts are easier to see in the deeper patches.
      if(standing>.02 && dist<41.) {
        vec2 cell=st*2.7;
        float seed=hash(floor(cell));
        float wave=fract(uTime*1.44+seed*32.);
        float radius=length(fract(cell)-.5+.23*(vec2(seed,fract(seed*17.))-.5));
        float ring=(1.-smoothstep(.013,.054,abs(radius-wave*.381)))*(1.-wave);
        c+=vec3(.093,.113,.12)*ring*standing*step(.64,seed);
      }
      c+=max(vec3(.0),ref-.57)*(.36+.52*wet)*film;
      c+=light*(.054+.08*wet)*pool*grazing;
      c+=t*vec3(1.,.63,.29)*(.067+.082*tunnelLamp)*smoothstep(2.,7.,d);

      c*=1.-(.42+.15*t)*smoothstep(7.08,8.247,d);
      float shadow=0.;
      vec3 reflection=vec3(0.);
      for(int i=0;i<${MAX_CARS};i++){
        vec4 car=cars[i];
        if(car.w<0.)continue;
        vec2 delta=p.xz-car.xy;
        vec2 axis=vec2(sin(car.z),-cos(car.z));
        float dx=dot(delta,vec2(-axis.y,axis.x)), dz=dot(delta,axis);
        float box=max(abs(dx)/1.06,abs(dz)/2.26);
        float contact=1.-smoothstep(.72,1.28,box);
        if(uQuality>.4 && box<1.42){
          vec2 wheel=abs(vec2(dx,dz))-vec2(.884,1.33);
          float tyre=1.-smoothstep(.05,.33,length(wheel*vec2(1.1,.76)));
          contact=max(contact,tyre*1.16);
        }
        shadow=max(shadow,contact*.84);
        float back=-dz-1.75;
        if(back>0. && back<21.) {
          // Tail light streaks point towards the viewer, even in the side view.
          float alongView=dot(delta+axis*2.,-look.xz);
          float crossView=abs(dot(delta+axis*2.,vec2(-look.z,look.x)));
          float da=abs(crossView-.65*abs(dot(axis,look.xz)));
          float spread=.11+.073*max(0.,alongView);
          float fade=exp(-max(0.,alongView)*.32)*smoothstep(-.4,.3,alongView);
          float streak=(exp(-sq(da/spread))+.45*exp(-sq(crossView/1.14)))*fade;
          float wash=exp(-.82*abs(back)-.98*abs(dx));
          reflection+=vec3(1.,.041,.012)*(streak*(.45+wet*.55)+wash)*car.w*clamp(.72+stone*1.15+blotch,.06,1.4)*smoothstep(0.,.72,back);
        }
        if(i!=heroIndex && dz>1.) reflection+=vec3(.13,.16,.19)*(1.-smoothstep(2.,27.,dz))*(1.-smoothstep(2.,2.+.36*dz,abs(dx)));
      }
      c*=1.-shadow;
      c+=reflection*(1.-shadow);
      gl_FragColor=vec4(haze(c,p),1.);
    }`,
  })
  const roadGroup = new T.Group()
  for (let j = 0; j < 24; j++) {
    const positions: number[] = [],
      uvs: number[] = [],
      idx: number[] = []
    for (let i = 0; i <= 96; i++) {
      const s = ((j + i / 96) * LENGTH) / 24
      for (const d of [-HALF - 0.15, HALF + 0.15]) {
        const pos = at(s, d)
        positions.push(pos.x, pos.y, pos.z)
        uvs.push(d, s)
      }
      const a = i * 2
      if (i) idx.push(a - 2, a - 1, a, a, a - 1, a + 1)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    g.setIndex(idx)
    g.computeBoundingSphere()
    const surface = new T.Mesh(g, mat)
    surface.renderOrder = 1
    roadGroup.add(surface)
  }
  return { roadGroup, traffic, uniforms: mat.uniforms }
}

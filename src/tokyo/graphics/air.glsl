// Scene colours are linear. A square-root transfer preserves highlights up
// to 8x white on WebGL2 devices with only multisampled RGBA8 render targets.
uniform int uPhase,uCasting;
uniform float uTime,uQuality,uDawn;
uniform vec3 uHaze,uSun,uAmbient,uDirect;
uniform vec4 uHero,uLamps;
uniform vec4 uLaneFrame;
uniform sampler2D uSky,uTopo;
uniform highp sampler2DShadow uSunMap,uCarMap;
uniform mat4 uSunMatrix,uCarMatrix;
uniform vec2 uTexel;
const float PI=3.14159265;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
vec3 linearize(vec3 a){return a*a*(a*.305306+.682171)+a*.012523;}
vec3 outputLight(vec3 c){return sqrt(max(c,vec3(0.))*.125);}
vec3 readLight(vec3 c){return c*c*8.;}
vec2 polar(vec3 d){
  vec2 p=vec2(atan(uPhase==1?-d.x:d.x,d.z)*.15915494+.25,acos(clamp(d.y,-1.,1.))*.509295818);
  if(uPhase==1){
    p.x+=sin(uTime*.013)*.0031*smoothstep(.084,.37,d.y);
  }
  if(uPhase==0)p.y-=.064*smoothstep(-.09,.025,d.y);
  return p;
}
vec3 skyLod(vec3 d,float mip){
  vec2 uv=polar(d);
  vec3 a=vec3(0.);
  if(uDawn<1.)a=textureLod(uSky,uv,mip).rgb;
  if(uDawn>0.){
    vec2 shift=vec2(.3672222,.0666667*smoothstep(-.14,.208,d.y)*(1.-smoothstep(.34,.98,d.y)));
    vec3 b=textureLod(uSky,uv+shift,mip).rgb;
    a=uDawn>=1.?b:mix(a,b,uDawn);
  }
  a=a*a;
  vec3 skyColor=a*a*16.;
  if(uPhase==0){
    float dusk=pow(sat(dot(d,uSun)),6.);
    vec3 falloff=mix(vec3(.059,.092,.173),vec3(.284,.09,.048),dusk);
    skyColor*=falloff;
  }else if(uPhase==2)skyColor*=vec3(.708,.851,1.086);
  return skyColor;
}
vec3 sky(vec3 d){
  vec3 c=skyLod(d,0.);
  float light=sat(dot(d,uSun));
  if(uPhase==1){
    c*=mix(.74,.84,smoothstep(.08,.36,d.y));
    float direct=smoothstep(.03,.96,abs(uDawn*2.-1.));
    c+=vec3(.883,.422,.174)*pow(light,590.)*direct;
    c+=vec3(6.8,3.4,.91)*smoothstep(.99996,.999995,light)*direct;
    vec3 tint=mix(vec3(.76,.874,1.154),vec3(1.,.91,.79),pow(light,3.));
    c*=mix(vec3(1.),tint,uDawn);
    c+=vec3(.622,.257,.065)*pow(light,36.)*direct*uDawn;
  }else{
    float fog=1.-smoothstep(-.021,.083,d.y);
    c=mix(c,uHaze,fog*.87);
    if(uPhase==0)c+=vec3(1.49,.448,.084)*pow(light,288.);
  }
  return c;
}
float mist(float distanceToEye){
  float d=max(0.,distanceToEye-7.);
  return 1.-exp(-d*(uPhase==1?.00137:uPhase==0?.00211:.000673));
}
vec3 aerial(vec3 base,vec3 world){
  vec3 d=world-cameraPosition;
  float l=length(d);
  float m=uPhase==1?1.-exp(-max(0.,l-6.)*(.00036+.00032*exp(-l*.003))):mist(l);
  vec3 haze=uPhase==1?vec3(.247,.32,.405):uHaze;
  float g=pow(sat(dot(d/max(.01,l),uSun)),8.);
  haze+=uPhase==1?vec3(.476,.254,.097)*g:uPhase==0?vec3(.542,.197,.065)*g:vec3(.195,.162,.117)*g;
  if(uPhase==0)m=max(m,smoothstep(275.,534.,l));
  if(uPhase==2)m=max(m,smoothstep(614.,1180.,l));
  return mix(base,haze,m);
}
float shadowEdge(vec3 p){
  vec3 edge=min(p,1.-p);
  return smoothstep(.003,.112,min(edge.z,min(edge.x,edge.y)));
}
vec3 openness(vec3 p){
  vec4 q=texture2D(uTopo,(p.xz+vec2(561.,2321.))/3330.);
  return vec3(uSun.z<0.?q.g:q.r,q.a,q.b);
}
float mountainSun(vec3 p){
  if(uPhase!=1)return 1.;
  vec3 ground=openness(p);
  float height=ground.x*234.-98.;
  return .066+.934*smoothstep(-2.61,.68,p.y-height);
}
float sunVisibility(vec3 p,vec3 n){
  float skyline=mountainSun(p);
  vec3 st=(uSunMatrix*vec4(p+n*.046,1.)).xyz*.5+.5;
  float fade=shadowEdge(st);
  if(fade<=0.)return skyline;
  st.z-=.00021;
  if(uQuality<.75)return mix(1.,texture(uSunMap,st),fade)*skyline;
  // A moving two-texel box. Fractional edge weights avoid stepping from
  // one shadow texel to the next on the long, low-sun projections.
  vec2 q=st.xy/uTexel.x;
  vec2 f=fract(q);
  vec2 uv=(floor(q)+.5)*uTexel.x;
  float s=0.;
  for(int j=-1;j<=1;j++){
    float v=j<0?1.-f.y:j==0?1.:f.y;
    for(int i=-1;i<=1;i++){
      float u=i<0?1.-f.x:i==0?1.:f.x;
      vec2 sampleUV=uv+vec2(float(i),float(j))*uTexel.x;
      s+=texture(uSunMap,vec3(sampleUV,st.z))*u*v;
    }
  }
  return mix(1.,s*.25,fade)*skyline;
}
float carVisibility(vec3 p,vec3 n){
  vec3 st=(uCarMatrix*vec4(p+n*.008,1.)).xyz*.5+.5;
  float fade=shadowEdge(st);
  if(fade<=0.)return 1.;
  st.z-=.00049;
  float s=texture(uCarMap,st);
  vec2 k=vec2(.68,.37)*uTexel.y;
  s+=texture(uCarMap,st+vec3(k,0.));
  s+=texture(uCarMap,st-vec3(k,0.));
  s+=texture(uCarMap,st+vec3(k.y,-k.x,0.));
  s+=texture(uCarMap,st-vec3(k.y,-k.x,0.));
  return mix(1.,s*.2,fade);
}
vec3 daylight(vec3 n,float sun){
  float up=n.y*.5+.5;
  return mix(vec3(.089,.078,.065),uAmbient,up)+uDirect*(sun*max(.0,dot(n,uSun)));
}
// Paired, warm road luminaires on the Shuto expressway. Reconstruct a local
// fixture from the same 30 m spacing as the poles. Work in road space so
// the pool of light and the reflection line up as the camera turns.
vec3 carriageLight(vec2 uv,vec2 right,vec3 n,vec3 view,float gloss,out vec3 glint){
  float ds=15.-mod(uv.y+15.,30.);
  float fade=1.-smoothstep(10.,15.,abs(ds));
  vec3 diffuse=vec3(0.);
  glint=vec3(0.);
  for(int i=0;i<2;i++){
    float across=(i==0?-5.9:5.9)-uv.x;
    vec2 offset=across*right+ds*vec2(right.y,-right.x);
    vec3 l=vec3(offset.x,7.73,offset.y);
    float dist=dot(l,l);
    l*=inversesqrt(dist);
    vec3 glow=i==0?vec3(.888,.954,1.04):vec3(1.08,.837,.599);
    vec3 intensity=glow*(fade*4930./(dist*dist));
    float key=sat(dot(l,n));
    diffuse+=intensity*key;
    float specular=pow(sat(dot(n,normalize(l+view))),gloss);
    glint+=intensity*specular*key;
  }
  return diffuse;
}
// Local bore coordinates for camera-independent lighting on the moving
// car, its reflection and its surroundings. Positive x advances into Nagao.
vec2 boreSpace(vec3 p){
  vec2 d=p.xz-vec2(1630.4,32.5);
  float s=dot(d,vec2(-.8926,.45085));
  float t=s/303.;
  float across=dot(d,vec2(.45085,.8926))+36.1*t*(1.-t);
  return vec2(s,across);
}
float insideBore(vec3 p){
  if(uPhase!=1)return 0.;
  vec2 local=boreSpace(p);
  return (1.-smoothstep(6.2,10.3,abs(local.y)))*(1.-smoothstep(16.,22.,p.y))*
    smoothstep(-.83,8.,min(local.x,303.-local.x));
}
vec3 tunnelLights(vec3 p){
  vec2 uv=boreSpace(p);
  float depth=min(uv.x,303.-uv.x);
  float phase=abs(mod(uv.x+4.,8.)-4.);
  float nearLamp=exp(-phase*phase*.193-abs(abs(uv.y)-4.56)*.232);
  float openEnd=1.-smoothstep(-3.,26.,depth);
  vec3 sodium=vec3(.287,.188,.111)*(.43+nearLamp*.86);
  return mix(sodium,vec3(.623,.659,.722),openEnd*openEnd);
}
// Local metres relative to the centre of the service bay on Hakone.
vec3 garageSpace(vec3 p){
  vec3 d=p-vec3(148.97438,2.93582,399.27738);
  return vec3(dot(d.xz,vec2(-.99140,-.13087)),d.y,dot(d.xz,vec2(.13087,-.99140)));
}
float inGarage(vec3 p){
  if(uPhase!=1)return 0.;
  vec3 local=garageSpace(p);
  float depth=min(11.94-abs(local.x),6.44-abs(local.z));
  return smoothstep(-.61,1.31,depth)*(1.-smoothstep(4.36,6.04,local.y));
}
vec3 garageLight(vec3 p,vec3 n){
  vec3 local=garageSpace(p);
  float opening=smoothstep(-5.,6.,local.z);
  float roof=sat(.45+.55*n.y);
  float bank=abs(mod(local.x+2.3,4.6)-2.3);
  float fill=exp(-bank*bank*.27);
  float warmth=exp(-sq(local.x+4.6)*.12-sq(local.z+3.4)*.15);
  vec3 lamps=vec3(.543,.533,.504)*(.37+.63*roof)*(.73+.58*fill);
  vec3 skyFill=vec3(.47,.592,.714)*(.21+.67*opening)*(.37+.63*sat(-n.z));
  return lamps+skyFill+vec3(.379,.204,.078)*warmth;
}
vec3 headlights(vec3 p){
  vec2 r=p.xz-uHero.xz;
  float c=cos(uHero.w),s=sin(uHero.w);
  float depth=s*r.x-c*r.y;
  float side=abs(c*r.x+s*r.y);
  float width=1.+.17*max(depth,0.);
  float beam=1.-smoothstep(width*.17,width,abs(side-.73-depth*.056));
  float height=1.-smoothstep(.72,1.15+.016*depth,abs(p.y-uHero.y));
  return vec3(.81,.92,1.)*uLamps.x*height*beam*smoothstep(1.92,2.5,depth)*(1.-smoothstep(2.,22.,depth));
}

uniform sampler2D uAsphalt,uWear,uAggregate;
uniform float uRoadS,uLane,uWidth,uCount,uFinish;
varying vec2 road;
varying vec3 w,limits;
float stripe(float distanceToLine,float width,float pixel){
  return 1.-smoothstep(width-pixel,width+pixel,distanceToLine);
}
void main(){
  float x=road.x,s=road.y;
  vec3 v=cameraPosition-w;
  float dist=length(v);
  float extent=abs(mod(s-uRoadS+4650.,9300.)-4650.);
  if(uPhase==1&&extent>392.)discard;
  v/=max(.001,dist);
  vec3 n=normalize(cross(dFdx(w),dFdy(w)));
  if(n.y<0.)n=-n;
  // The two patches have incommensurate scales and rotations. A broad
  // mask breaks long scan seams before they repeat into the next lane.
  vec2 uv=road/4.39;
  vec2 other=mat2(.646,.763,-.763,.646)*road/6.32+vec2(.42,.79);
  float coverage=texture2D(uWear,road/vec2(19.42,23.8)).r;
  float patchMix=smoothstep(.357,.649,coverage);
  vec3 grit=texture2D(uAsphalt,uv).rgb;
  vec3 wear=texture2D(uWear,road/9.7).rgb;
  vec3 stone=mix(texture2D(uAggregate,uv).rgb,texture2D(uAggregate,other).rgb,patchMix);
  grit=mix(grit,texture2D(uAsphalt,other).rgb,patchMix);
  float tide=texture2D(uWear,road/vec2(21.,16.)+vec2(.21,.48)).r;
  float noise=(grit.b-.5)*1.22+(wear.g-.5)*.53;
  float lane=mod(x+uLane*uCount*.5,uLane);
  float wheel=abs(abs(lane-uLane*.5)-.81);
  float tracks=exp(-wheel*wheel*3.8);
  bool pass=uPhase==1;
  float px=clamp(.52*fwidth(x),.002,.24);
  float py=clamp(.52*fwidth(s),.002,2.);
  float line=stripe(min(lane,uLane-lane),.078,px);
  line*=step(abs(x),uLane*(uCount*.5-.5));
  float shoulderWidth=x<0.?limits.x:limits.y;
  float turnout=smoothstep(.16,1.95,shoulderWidth-uWidth);
  float ledge=abs(x)-(uWidth-.58);
  float edge=stripe(abs(ledge),.077,px);
  if(pass){
    line=stripe(abs(x),.077,px);
    float dots=stripe(abs(mod(s+2.,4.)-2.),.87,py);
    edge*=mix(1.,dots,turnout);
    edge=max(edge,stripe(abs(abs(x)-shoulderWidth+.37),.067,px)*turnout);
    // Painted bays are parallel to the direction of travel.
    float pair=abs(abs(x)-uWidth-1.76)-1.27;
    float bays=max(stripe(abs(pair),.052,px),stripe(abs(mod(s,7.)-3.5),.056,py)*step(pair,.0));
    edge=max(edge,.86*bays*smoothstep(3.83,5.58,shoulderWidth-uWidth));
  }
  else line*=stripe(abs(mod(s+2.,9.)-4.5),1.7,py);
  float seam=stripe(abs(mod(s+10.,44.)-22.),.054,py);
  float finish=step(abs(s-uFinish),1.)*step(1.,mod(floor(x*2.)+floor(s*2.),2.));
  float shoulder=smoothstep(-.1,.19,ledge)*(1.-turnout*.66);
  float paint=sat(max(max(line,edge),finish)*(.91+.63*noise));
  vec3 base=linearize(stone)*vec3(.91,.95,1.04);
  base*=.99+.13*(tide-.5)+.236*(wear.x-.5)+.24*noise-.136*tracks-.14*shoulder;
  if(!pass)base*=1.-.51*seam;
  else{
    float chevron=smoothstep(.011,.021,abs(limits.z))*(1.-smoothstep(3.91,4.145,abs(x)));
    float stops=stripe(abs(mod(s+.27*abs(x),3.8)-1.9),1.13,py);
    float band=chevron*mix(stops,1.,smoothstep(.021,.029,abs(limits.z)));
    vec3 gritRed=linearize(vec3(.594,.252,.174))*(.93+.624*noise-.28*tracks);
    base=mix(base,gritRed,.78*band);
  }
  vec3 laneCol=vec3(.76,.74,.659);
  if(pass&&line>0.)laneCol=vec3(.867,.367,.03);
  if(!pass&&x<0.&&edge>0.)laneCol=vec3(.86,.48,.123);
  base=mix(base,laneCol*(.89+noise*.7),paint);
  float shadow=sunVisibility(w,n)*carVisibility(w,n);
  vec3 tangent=normalize(dFdx(w)*dFdy(road.y)-dFdy(w)*dFdx(road.y));
  vec3 nor=normalize(n+((grit.r-.5)*tangent+(grit.g-.5)*cross(n,tangent))*.29);
  vec3 r=reflect(-v,nor);
  float angle=1.-sat(dot(nor,v));
  vec3 col=base*daylight(nor,shadow);
  if(uPhase==0){
    vec2 right=normalize((dFdx(w.xz)*dFdy(s)-dFdy(w.xz)*dFdx(s))*sign(dFdx(x)*dFdy(s)-dFdy(x)*dFdx(s)));
    vec3 reflection;
    vec3 pool=carriageLight(road,right,nor,v,39.,reflection);
    col+=base*pool*(.799+.45*noise);
    col+=reflection*(.125+.116*grit.g);
  }
  vec3 normalSpec=vec3(.021,.024,.03)*(.61+.47*grit.r)*(.42+.72*angle*angle);
  float light=pow(sat(dot(r,uSun)),22.);
  col+=uDirect*light*shadow*(.119+.042*noise)*(1.-paint*.44);
  col+=normalSpec*(1.-paint*.77);
  if(pass){
    // Thin films in hollows and polished wheel paths catch the sky. Keep
    // individual grains and the matte paint visible through the reflection.
    float film=smoothstep(.38,.704,tide+.098*tracks+.114*(wear.b-.5));
    float polish=(.183+.475*film+.252*tracks)*(1.-paint*.66);
    float graze=pow(angle,3.);
    vec3 reflected=skyLod(r,4.8-1.43*film);
    reflected=min(reflected,vec3(2.5))*vec3(.322,.374,.445);
    float litSky=shadow*.77+.23;
    float sparkle=sat(dot(r,uSun));
    float lobe=.282*pow(sparkle,49.)+1.021*pow(sparkle,206.);
    col*=.963-.243*film-.119*tracks-.17*(1.-shadow);
    col+=reflected*polish*(.071+.413*graze)*litSky;
    col+=uDirect*lobe*shadow*polish*(.504+.624*noise)*(.148+.711*graze);
  }
  float underground=insideBore(w);
  if(underground>.0){
    vec3 lamp=tunnelLights(w);
    float lineGlow=exp(-sq(abs(x)-3.16)*1.73)*.066;
    vec3 reflection=lamp*(.038+lineGlow)*(.72+.83*noise);
    col=mix(col,base*lamp+reflection,underground);
  }
  col+=headlights(w)*base*(.51+.653*underground);
  // Narrow verge occlusion, then a second contact term for skylight below
  // the car. The directional wheel and body shadows come from the depth map.
  col*=.41+.59*smoothstep(.0,.63,shoulderWidth-abs(x));
  vec2 offset=w.xz-uHero.xz;
  float sn=sin(uHero.w),cs=cos(uHero.w);
  vec2 local=vec2(dot(offset,vec2(cs,sn)),dot(offset,vec2(-sn,cs)));
  float e=length(max(vec2(0.),abs(local)-vec2(.731,1.952)));
  float contact=1.-smoothstep(.0,.32,e);
  float soft=1.-smoothstep(.03,1.05,e);
  float tyres=length(max(vec2(0.),abs(abs(local)-vec2(.762,1.331))-vec2(.086,.125)));
  col*=(1.-.54*contact-.39*soft)*(.17+.83*smoothstep(.0,.166,tyres));
  float back=exp(-.74*sq(local.y-2.78)-1.34*sq(abs(local.x)-.62));
  col+=vec3(.165,.005,.001)*back*uLamps.y*(1.+noise);
  vec3 result=mix(aerial(col,w),col,underground*.97);
  if(pass)result=mix(result,vec3(.032,.043,.034),smoothstep(257.,390.,extent));
  gl_FragColor=vec4(outputLight(result),1.);
}

varying vec2 st;
uniform sampler2D picture,bloom;
uniform vec2 pixel;
uniform float clock,power;
uniform int phase;
uniform vec3 solar;
vec3 tonemap(vec3 c){
  // Filmic toe plus a soft, low-chroma white point on the brightest metal.
  vec3 x=c*.924;
  vec3 rgb=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);
  vec3 srgb=pow(clamp(rgb,.0,1.),vec3(.45455));
  float lum=dot(srgb,vec3(.2126,.7152,.0722));
  return mix(vec3(lum),srgb,1.-.22*smoothstep(.77,1.,lum));
}
float luminance(vec3 c){return dot(c,vec3(.239,.673,.088));}
vec3 antialias(vec2 uv){
  vec3 c=texture2D(picture,uv).rgb;
  vec2 px=vec2(pixel.x,0.),py=vec2(0.,pixel.y);
  vec3 a=texture2D(picture,uv-px).rgb;
  vec3 b=texture2D(picture,uv+px).rgb;
  vec3 d=texture2D(picture,uv-py).rgb;
  vec3 e=texture2D(picture,uv+py).rgb;
  float x=luminance(c),l=luminance(a),r=luminance(b),u=luminance(d),v=luminance(e);
  float lo=min(x,min(min(l,r),min(u,v)));
  float hi=max(x,max(max(l,r),max(u,v)));
  float range=hi-lo;
  vec3 local=(a+b+d+e)*.25;
  float sub=abs((l+r+u+v)*.25-x)/max(.0001,range);
  // A lone lit needle or a glint between branches has no reliable edge
  // tangent. Avoid sharpening it and reconstruct from the four neighbours.
  float peak=smoothstep(.32,.91,sub);
  if(range<max(.021,hi*.133))return clamp(c+(c-local)*(.147-.49*peak),0.,1.);
  vec2 axis=vec2(u-v,r-l);
  axis*=pixel/max(.0001,max(abs(axis.x),abs(axis.y)));
  vec3 nearColor=(texture2D(picture,uv+axis*.525).rgb+texture2D(picture,uv-axis*.525).rgb)*.5;
  vec3 distant=(texture2D(picture,uv+axis*1.54).rgb+texture2D(picture,uv-axis*1.54).rgb)*.5;
  vec3 blend=nearColor*.56+distant*.44;
  float target=luminance(blend);
  if(target>hi||target<lo)blend=nearColor;
  vec3 filtered=mix(c,blend,.617);
  float edge=max(abs(u-v),abs(r-l))/range;
  return mix(filtered,local,.117+peak*(.54-.22*edge));
}
void main(){
  vec2 p=st-.5;
  float radius=dot(p,p);
  vec3 c=antialias(st);
  if(power>.01){
    vec2 d=p*power*.045*smoothstep(.028,.32,radius);
    vec3 sc=texture2D(picture,st-d*.33).rgb+texture2D(picture,st-d*.66).rgb+texture2D(picture,st-d).rgb;
    c=mix(c,sc/3.,.49);
  }
  c=c*c*8.;
  vec3 light=vec3(0.);
  for(int i=0;i<8;i++){
    float a=float(i)*.785398;
    vec2 delta=vec2(sin(a),cos(a))*pixel;
    light+=texture2D(bloom,st+delta*6.).rgb*.071;
    light+=texture2D(bloom,st+delta*23.).rgb*.052;
  }
  c+=light*(phase==1?.251:.183);
  if(solar.z>.0&&solar.x>-.37&&solar.x<1.37&&solar.y>-.23&&solar.y<1.23){
    vec2 ds=(st-solar.xy)*vec2(pixel.y/pixel.x,1.);
    float r=length(ds);
    float halo=exp(-6.2*r);
    float sunlit=texture2D(bloom,solar.xy).r;
    float glare=smoothstep(.051,.82,sunlit);
    // Screen-space scattering is gated by the visible bright sky. A ridge
    // or a portal can eclipse the disk rather than glowing through it.
    if(phase==1&&r<.57){
      float rays=0.;
      for(int i=0;i<9;i++){
        float k=(float(i)+.5)*.078;
        vec2 sampleAt=mix(st,solar.xy,k);
        rays+=texture2D(bloom,sampleAt).r*(.111-.066*k);
      }
      float shafts=rays*(1.-smoothstep(.12,.57,r));
      c+=vec3(.974,.582,.231)*shafts*.183*solar.z;
    }
    c+=solar.z*vec3(1.,.58,.24)*halo*glare*.194;
  }
  c=tonemap(c);
  if(phase==1){
    float y=luminance(c);
    c=mix(vec3(y,y,y),c,1.064);
    c+=vec3(-.009,.003,.015)*(1.-smoothstep(.02,.46,y));
    c+=vec3(.017,.005,-.008)*smoothstep(.48,.91,y);
  }
  c=mix(c,c*c*(3.-2.*c),.079);
  c*=1.-.245*radius;
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))));
  gl_FragColor=vec4(c+(grain-.5)/207.,1.);
}

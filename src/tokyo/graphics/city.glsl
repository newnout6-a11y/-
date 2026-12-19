varying vec4 shade;
varying vec3 vNorm,w;
varying vec2 vSt;
uniform sampler2D uSigns,uBlocks,uGround,uRelief,uCanopy,uPanel,uWear,uGrove,uWild,uBuilding,uProps;
uniform float uMirror;
uniform mat4 uWaterMatrix;
uniform sampler2D uLake;
vec3 tile(sampler2D atlas,int index,vec2 st){
  vec2 cell=vec2(float(index%3),float(index/3));
  vec2 scale=vec2(.3333333,.5);
  return textureGrad(atlas,(cell+.004+.992*fract(st))*scale,dFdx(st)*scale,dFdy(st)*scale).rgb;
}
vec3 materialTile(int t,vec2 coord){
  int k=t-100;
  vec2 cell=vec2(float(k%8),float(k/8));
  vec2 size=vec2(.125,.166666667);
  vec2 st=t<116?fract(coord):clamp(coord,0.,1.);
  return linearize(textureGrad(uBuilding,(cell+.012+st*.976)*size,dFdx(coord)*size,dFdy(coord)*size).rgb);
}
vec3 surfaceNormal(vec3 w,vec3 normal,vec2 uv,vec3 detail){
  vec3 dp1=dFdx(w),dp2=dFdy(w);
  vec2 a=dFdx(uv),b=dFdy(uv);
  vec3 q=cross(dp2,normal),r=cross(normal,dp1);
  vec3 t=q*a.x+r*b.x, v=q*a.y+r*b.y;
  float k=inversesqrt(max(1.e-10,max(dot(t,t),dot(v,v))));
  return normalize(normal*detail.z+k*(t*detail.x-v*detail.y));
}
// Different frequencies of decay, young moss and rock weathering. The
// road cut and the broad terrain use identical coordinates where they meet.
vec3 bankCover(vec3 w,vec3 n,vec3 ground,float meadow){
  vec2 st=w.xz+w.y*vec2(.35,.68);
  vec3 patch=texture2D(uWear,st*.063).rgb;
  vec3 leaf=linearize(tile(uGround,3,st*.29));
  vec3 moss=linearize(tile(uGround,4,st*.18));
  vec3 litter=linearize(tile(uGround,1,st*.173));
  vec3 rock=linearize(tile(uGround,2,st*.103));
  float soil=smoothstep(.23,.594,patch.r+.08*n.x);
  float face=smoothstep(.69,.94,1.-n.y+patch.b*.79);
  vec3 floorColor=mix(leaf*vec3(.83,.79,.642),litter*vec3(.64,.66,.68),soil);
  floorColor=mix(floorColor,moss*vec3(.65,.76,.61),.18+.47*ground.b);
  vec3 dry=mix(leaf,litter,.37)*vec3(2.47,1.85,.96);
  vec3 earth=mix(floorColor,dry,meadow);
  earth=mix(earth,rock*vec3(.74,.733,.676),face*.67);
  return earth*(.87+.39*patch.g)*(.98-.65*ground.b)*(.63+.37*ground.g);
}
// The canopy and terrain under it need identical air perspective. A
// different extinction law makes every distant crown a bright speck.
vec3 mountainAir(vec3 c,float d,float y,float sun){
  float high=smoothstep(490.,2320.,y);
  float valley=(1.-smoothstep(-35.,192.,y))*smoothstep(80.,890.,d);
  float optical=d*(.000018+.000378*exp(-d*.00045))*(1.03-.58*high);
  float back=pow(sun,7.);
  float mist=1.-exp(-optical-valley*.107);
  vec3 air=mix(vec3(.174,.252,.341),vec3(.49,.322,.213),back);
  return mix(c,air,mist)+vec3(.11,.051,.026)*back*smoothstep(290.,3600.,d);
}

// The valley, caldera rim and summit use continuous world coordinates.
vec3 landscape(vec3 p,vec3 n,vec3 color,vec2 exposure){
  vec3 dir=p-cameraPosition;
  float distanceToEye=max(.05,length(dir));
  dir/=distanceToEye;
  float sun=sat(dot(uSun,dir));
  float altitude=max(.0,p.y+37.);
  float ledge=smoothstep(970.,2270.,altitude);
  vec2 st=p.xz+p.y*vec2(.217,.57);
  vec3 noise=texture2D(uWear,st*.011).rgb;
  vec3 cover=tile(uGround,1,st*.197);
  float forest=(.55+1.89*cover.g)*(.54+.82*noise.x);
  vec3 albedo=linearize(color)*mix(forest,.852+.274*noise.g,ledge);
  float vis=exposure.x;
  if(distanceToEye<920.){
    vec3 ground=openness(p);
    float meadow=smoothstep(.301,.458,color.r);
    vec3 soil=bankCover(p,n,ground,meadow);
    float coverage=.934*(1.-smoothstep(91.,302.,distanceToEye));
    albedo=mix(albedo*(1.-.68*ground.b),soil,coverage);
    vis*=1.-.87*ground.b;
    if(distanceToEye<179.)vis*=sunVisibility(p,n);
  }
  float outcrop=smoothstep(180.,1850.,altitude);
  float lit=sat(dot(n,uSun))*(.025+.975*vis);
  vec3 fill=(.52+.45*n.y)*vec3(.361,.436,.563);
  vec3 direct=uDirect*lit;
  vec3 c=albedo*(fill*exposure.y+direct);
  c*=mix(1.,.88+.264*noise.r,outcrop);
  float slope=1.-smoothstep(175.,410.,p.y);
  float woods=slope*smoothstep(280.,940.,distanceToEye);
  vec3 canopy=vec3(.022,.043,.039)*(.446+.48*exposure.y+.74*lit)*(.58+.92*noise.x);
  c=mix(c,canopy,woods*.72);
  // Give snow gullies a cold shaded side and warm grazing illumination.
  if(altitude>810.){
    float facet=dot(n,normalize(vec3(-.86,.29,.46)));
    float crag=smoothstep(.13,.76,noise.g+facet*.21);
    float snow=smoothstep(.295,.704,color.b);
    c*=1.+ledge*(.734*facet+.35*(crag-.5));
    c+=snow*ledge*mix(vec3(.046,.081,.132),vec3(.362,.261,.173),sat(.39+facet*.84));
  }
  return mountainAir(c,distanceToEye,p.y,sun);
}
vec3 reservoir(vec3 p){
  vec3 v=cameraPosition-p;
  float dist=length(v);
  v/=max(.01,dist);
  // Three incommensurate wave scales with distance filtering. The normal
  // fields travel in different directions instead of sliding the whole lake.
  vec2 uv=vec2(dot(p.xz,vec2(.066,.017)),dot(p.xz,vec2(-.035,.119)));
  vec3 a=tile(uRelief,1,uv+uTime*vec2(.009,.027));
  vec3 b=tile(uRelief,2,uv.yx*.248-uTime*vec2(.011,.017));
  vec3 c=tile(uRelief,3,p.xz*vec2(.011,.023)+uTime*vec2(.009,-.012));
  float high=1.-smoothstep(76.,479.,dist);
  vec2 waves=(a.rg-.5)*(.047+.103*high)+(b.rg-.5)*.129+(c.gr-.5)*.072;
  waves*=.56+.76*c.g;
  vec3 normal=normalize(vec3(waves.x,1.,waves.y));
  vec3 r=reflect(-v,normal);
  float edge=pow(1.-sat(dot(normal,v)),4.);
  vec3 skyColor=skyLod(r,3.2);
  vec3 reflection=mix(vec3(.041,.078,.079),skyColor,smoothstep(.004,.173,r.y));
  if(uMirror>.5){
    vec4 clip=uWaterMatrix*vec4(p,1.);
    vec2 st=.5+.5*clip.xy/max(.01,clip.w);
    float fade=smoothstep(.001,.046,min(min(st.x,1.-st.x),min(st.y,1.-st.y)));
    vec2 off=(waves+vec2(0.,waves.x*.47))*vec2(.17,.372);
    vec3 mirror=readLight(texture2D(uLake,clamp(st+off,.002,.998)).rgb);
    reflection=mix(reflection,mirror,.92*fade);
  }
  vec3 base=mix(vec3(.016,.068,.079),vec3(.042,.103,.123),a.g);
  vec3 surface=mix(base,reflection,.345+.519*edge);
  float glint=sat(dot(r,uSun));
  surface+=uDirect*(pow(glint,320.)*.32+pow(glint,1480.)*2.53)*(.56+.44*high);
  return mix(surface,uHaze,.276*(1.-exp(-dist*.00057)));
}
vec3 fluid(vec2 uv){
  vec2 size=vec2(.23958333,.23958333);
  vec2 lookup=(vec2(1568.,2304.)+736.*fract(uv))/3072.;
  return textureGrad(uProps,lookup,dFdx(uv)*size,dFdy(uv)*size).rgb;
}
void main(){
  int t=int(shade.a+.5);
  if(uMirror<-.5&&w.y<(uPhase==2?-40.996:-81.846))discard;
  if(t==80||t==81){
    vec3 terrain=landscape(w,normalize(vNorm),shade.rgb,vSt);
    gl_FragColor=vec4(outputLight(terrain),1.);
    return;
  }
  if(t==82||t==49){
    gl_FragColor=vec4(outputLight(reservoir(w)),1.);
    return;
  }
  // Fractions are exact eighths. Hill trees have no fraction. Ease the
  // other three meshes per fragment while both neighbours are resident.
  float tier=shade.a-float(t);
  float density=1.;
  if(tier>.06&&t>=83&&t<=87){
    float range=length(uHero.xz-w.xz);
    if(tier<.19)density=1.-smoothstep(39.,62.,range);
    else if(tier<.31)density=smoothstep(27.,51.,range)*(1.-smoothstep(148.,193.,range));
    else density=smoothstep(122.,172.,range);
    if(density<((uCasting!=0||uQuality<.75)?.49:.092))discard;
  }
  bool tree=t==60||t==61||t==83||t==85||t==87||t==88;
  if(tree){
    float d=max(.01,length(cameraPosition-w));
    float filterScale=t==85?1.31:t==83?1.47:1.16;
    vec2 dx=dFdx(vSt)*filterScale,dy=dFdy(vSt)*filterScale;
    // At grazing angles a footprint can span several neighbouring cells.
    // Once smaller than a pixel a twig must not pick up the solid bark.
    float footprint=max(dot(dx,dx),dot(dy,dy));
    if(t==83){
      float limit=min(1.,.079*inversesqrt(max(.0000001,footprint)));
      dx*=limit;
      dy*=limit;
    }
    vec4 plant=t>=87?textureGrad(uWild,vSt,dx,dy):t>82?textureGrad(uGrove,vSt,dx,dy):textureGrad(uCanopy,vSt,dx,dy);
    float cut=t==85?.377:t==83?.388:t==88?.297:.354;
    float width=max(.51+.218*smoothstep(8.,61.,d),fwidth(plant.a)*1.26);
    float coverage=sat((plant.a-cut)/width+.5)*density;
    if(t==83)coverage*=1.-.89*smoothstep(.011,.156,footprint);
    if(t==85){
      float border=min(1.-abs(vNorm.x),min(1.-vNorm.z,vNorm.z)*2.);
      coverage*=smoothstep(.0,.043+.263*smoothstep(314.,1520.,d),border);
    }
    if(coverage<((uCasting!=0||uQuality<.75)?.46:.103))discard;
    if(uCasting!=0){gl_FragColor=vec4(1.);return;}
    vec3 view=(w-cameraPosition)/d;
    float back=pow(sat(dot(view,uSun)),6.);
    vec3 leaf=linearize(plant.rgb*shade.rgb);
    vec3 c=vec3(0.);
    if(t==85){
      float crown=.16+.84*smoothstep(.19,.9,vNorm.z);
      float sunshine=vNorm.y*crown;
      vec3 reflected=leaf*(uAmbient*(.278+.31*crown)+uDirect*sunshine*(.16+.31*back));
      float merge=smoothstep(205.,1020.,d);
      vec3 wood=vec3(.023,.043,.037)*(.59+.32*crown+.4*sunshine);
      reflected=mix(reflected,wood,.923*merge);
      c=mountainAir(reflected,d,w.y,sat(dot(view,uSun)));
    }else{
      vec3 branch=normalize(vNorm);
      float direct=sunVisibility(w,uSun*.85);
      float facing=t==83?sat(dot(branch,uSun)):t>=87?abs(dot(branch,uSun))*.72:.29;
      float trans=direct*(.053+facing*.471+back*.589);
      float a=t==83?.532+.241*branch.y:t==60?.49:t==61?.362:.52;
      if(t==61)leaf*=vec3(.76,.81,.674);
      if(t==83)leaf*=vec3(.74,.824,1.04);
      c=leaf*(a*uAmbient+uDirect*trans);
      c+=leaf*back*.13;
      c+=headlights(w)*leaf*.34;
      c=aerial(c,w);
    }
    gl_FragColor=vec4(outputLight(c),coverage);
    return;
  }
  if(t==64){
    vec2 q=abs(vSt-.5);
    if(q.y>.421||q.x*.866+q.y*.5>.42)discard;
  }else if(t>=70&&t<=73&&length(vSt-.5)>.494)discard;
  if(uCasting!=0){gl_FragColor=vec4(1.);return;}
  vec3 n=normalize(vNorm);
  vec3 eye=normalize(cameraPosition-w);
  if(dot(eye,n)<0.)n=-n;
  vec3 base=linearize(shade.rgb);
  vec3 spec=vec3(0.);
  float lit=sunVisibility(w,n);
  if(t==149||t==150){
    vec3 tex=texture2D(uProps,vSt).rgb;
    base*=linearize(tex);
    vec3 ray=reflect(-eye,n);
    spec+=uDirect*lit*pow(sat(dot(ray,uSun)),85.)*.086;
    spec+=vec3(.023,.026,.032)*pow(1.-sat(dot(eye,n)),4.);
    if(t==150)spec+=vec3(1.,.914,.763)*(.79+tex*2.7);
  }else if(t==151){
    vec3 local=garageSpace(w);
    vec3 floorTile=materialTile(108,local.xz*.183);
    float bank=abs(mod(local.x+2.3,4.6)-2.3);
    float mark=1.-smoothstep(.039,.059,abs(bank-1.68));
    mark*=smoothstep(-4.56,-4.53,local.z)*(1.-smoothstep(5.69,5.713,local.z));
    float pit=1.-smoothstep(.15,.18,abs(local.z-5.95));
    float stripe=step(.5,fract(local.x*1.88+local.z*1.47));
    vec3 paint=mix(vec3(.058,.064,.058),vec3(.816,.459,.092),stripe);
    float wear=.717+.59*floorTile.x;
    base=mix(floorTile*vec3(.742,.764,.751),vec3(.631,.602,.478),mark*wear*.79);
    base=mix(base,paint,pit*.9)*wear;
    float d=length(max(vec2(0.),abs(local.xz)-vec2(.749,1.937)));
    float tyres=length(max(vec2(0.),abs(abs(local.xz)-vec2(.781,1.33))-vec2(.10,.169)));
    float occ=1.-.486*(1.-smoothstep(.0,.34,d))-.461*(1.-smoothstep(.1,1.18,d));
    float contact=mix(1.,occ*(.121+.879*smoothstep(.0,.155,tyres)),inGarage(uHero.xyz));
    float wall=smoothstep(.0,1.64,min(11.94-abs(local.x),6.44+local.z));
    float edge=pow(1.-sat(dot(n,eye)),4.);
    vec3 ray=reflect(-eye,n);
    vec3 h=garageSpace(w+ray*(4.32/max(.032,ray.y)));
    float glow=(1.-smoothstep(4.1,6.71,abs(h.z)))*exp(-sq(abs(h.x)-2.29)*2.16);
    spec+=vec3(.078,.082,.087)*glow*wear;
    spec+=vec3(.147,.193,.24)*edge*smoothstep(4.,10.,h.z)*wear;
    spec+=vec3(.036,.011,.002)*uLamps.y*exp(-sq(local.z+2.81)-sq(abs(local.x)-.66));
    spec*=contact;
    vec2 mapUV=(vec2(8.,1928.)+clamp((local.xz+vec2(12.,6.46))/vec2(24.,13.14),.002,.998)*vec2(1536.,840.))/3072.;
    vec3 bounce=texture2D(uProps,mapUV).rgb;
    vec3 ao=1.53*bounce*bounce;
    base*=contact*(.56+.44*wall)*ao*1.194;
    spec*=ao;
    lit*=carVisibility(w,n);
  }else if(t==152){
    float edge=pow(1.-sat(dot(n,eye)),4.);
    vec3 r=reflect(-eye,n);
    float dust=tile(uGround,5,w.xy*.26+w.zy*.14).y;
    vec3 pane=mix(vec3(.056,.077,.089),skyLod(r,3.7),smoothstep(.01,.49,r.y));
    spec+=pane*(.157+.47*edge)*(.69+.54*dust)+base*.43;
    base*=.27;
  }else if(t==153){
    vec2 course=vSt-vec2(0.,uTime*.547);
    vec3 spray=fluid(course*vec2(1.26,.812));
    vec3 foam=fluid(vec2(course.x*.62,course.y*.537+.13));
    float strands=smoothstep(.13,.883,.627*spray.r+.554*foam.b);
    float fade=t==153?smoothstep(.0,.873,vSt.y):1.;
    float pulse=foam.r*.38+spray.g*.37+.242*strands;
    float opacity=smoothstep(.22,.54,pulse+.036*fade)*(.37+.73*shade.x);
    if(opacity<.132)discard;
    vec3 tint=mix(vec3(.047,.169,.189),vec3(.842,.88,.921),pulse);
    vec3 stream=tint*(vec3(.276,.332,.374)+.213*uDirect*lit+.211*fade);
    stream*=.563+.459*shade.r;
    gl_FragColor=vec4(outputLight(aerial(stream,w)),opacity);
    return;
  }else if(t==154||t==155){
    float radius=length(vSt-.5)*2.;
    vec3 a=fluid(w.xz*.27+uTime*vec2(.047,.172));
    vec3 b=fluid(w.zx*.113-uTime*vec2(.119,.069));
    float foam=t==154?1.-smoothstep(.292,1.,radius+.43*(a.b-.5)):(1.-vSt.y)*(1.-smoothstep(.0,.56,abs(vSt.x-.5)));
    float wet=sat(foam*(a.g*.66+.979*b.g+.315));
    if(wet<.092)discard;
    vec3 froth=vec3(.364,.512,.558)*(.267+.69*a.g+.287*b.b);
    gl_FragColor=vec4(outputLight(aerial(froth,w)),wet);
    return;
  }else if(t==156){
    // Ink panels and fine paper ribs disappear into their average colour
    // before they are smaller than a pixel.
    float arc=vSt.x*4.;
    float wave=cos(6.2831853*arc);
    float spread=clamp(.09+fwidth(arc)*2.74,.09,1.);
    float ink=mix(smoothstep(-spread,spread,wave),.5,smoothstep(.29,.76,fwidth(arc)));
    float fold=vSt.y*23.;
    float rib=1.+.126*cos(6.2831853*fold)*(1.-smoothstep(.14,.54,fwidth(fold)));
    float wick=sat(1.-sq(vSt.y*2.-1.));
    float edge=.36+.64*sat(dot(n,eye));
    vec3 paper=mix(vec3(1.,.819,.59),base,ink);
    vec3 lamp=paper*edge*rib*(vec3(.264,.311,.372)+vec3(1.51,1.19,.819)*wick);
    lamp+=uDirect*lit*sat(dot(n,uSun))*paper*.422;
    gl_FragColor=vec4(outputLight(aerial(lamp,w)),1.);
    return;
  }else if(t>=100){
    vec3 enamel=materialTile(t,vSt);
    base*=enamel;
    if(t>=116){
      float bright=t==131?.82:t==146?.731:t==135?.096:.19;
      spec+=base*bright;
    }else{
      vec3 r=reflect(-eye,n);
      float shine=t==103||t==109||t==110?.09:.024;
      spec+=uDirect*lit*pow(sat(dot(r,uSun)),46.)*shine;
    }
  }else if(t>=90&&t<=97){
    float darkness=insideBore(w);
    if(t==90||t==91){
      float wall=t==91?1.:0.;
      vec3 tiles=materialTile(115,vSt*.167);
      float seamX=min(.5,abs(mod(vSt.x+.15,.3)-.15));
      float seamY=min(.5,abs(mod(vSt.y+.117,.234)-.117));
      float seam=1.-smoothstep(.002,.011,min(seamX,seamY));
      float rib=1.-smoothstep(.021,.052,abs(mod(vSt.x+2.,4.)-2.));
      float belt=smoothstep(1.72,1.748,vSt.y)*(1.-smoothstep(1.94,1.968,vSt.y));
      vec3 glaze=mix(vec3(.642,.654,.596),vec3(.064,.196,.165),belt);
      vec3 lining=tiles*vec3(.661,.646,.593);
      vec3 wallCol=glaze*(.681+tiles)*(.91-.19*seam);
      base=mix(lining,wallCol,wall)*(1.-rib*.372);
      if(t==90)base*=.77+.22*cos(vSt.y*.74);
      if(t==91)base*=.38+.62*smoothstep(.0,.84,vSt.y);
      spec+=vec3(.038,.029,.022)*pow(1.-sat(dot(eye,n)),4.);
    }
    if(t==92)spec+=base*3.93;
    if(t==94)spec+=base*.32;
    if(t==93){
      vec3 cloud=skyLod(reflect(-eye,n),5.);
      base*=.69+.89*tile(uGround,5,(w.xz+w.xy)*.18).x;
      spec+=cloud*(1.-darkness)*(.033+.096*pow(1.-sat(dot(eye,n)),4.));
    }
    vec3 roof=base*mix(daylight(n,lit),tunnelLights(w),darkness)+spec;
    roof+=headlights(w)*base*.887;
    roof=mix(aerial(roof,w),roof,darkness*.98);
    gl_FragColor=vec4(outputLight(roof),1.);
    return;
  }else if(t<16 && t!=14){
    vec2 cell=vec2(float(t%4),float(t/4));
    vec2 uv=cell*.25+.0015+.247*fract(vSt);
    vec3 tex=textureGrad(uBlocks,uv,dFdx(vSt)*.247,dFdy(vSt)*.247).rgb;
    if(t<8){
      vec3 r=reflect(-eye,n);
      vec3 refl=skyLod(normalize(r+vec3(.0,.021,.0)),2.);
      float edge=pow(1.-sat(dot(n,eye)),3.);
      float window=smoothstep(.052,.28,tex.b);
      float glass=window*(.153+.33*edge);
      float plinth=smoothstep(-16.,46.,w.y);
      vec3 tinted=base;
      base*=vec3(.32,.354,.396)*(.43+.71*tex.r-.332*window);
      spec+=mix(vec3(.031,.042,.061),refl,smoothstep(-.06,.423,r.y))*glass*(.42+.58*plinth);
      base*=.573+.428*plinth;
      if(uPhase==0){
        float occupied=smoothstep(.25,.547,max(tex.g,tex.r));
        spec+=linearize(tex)*tinted*(.089+.77*occupied)*vec3(1.19,.889,.672);
        spec+=vec3(.028,.022,.011)*pow(plinth,3.);
      }else{
        spec+=linearize(tex)*.152;
        base*=.775+.215*tinted;
      }
    }else base*=tex*1.74;
  }else if(t>=16&&t<48){
    int k=t-16;
    vec2 uv=k<16?vec2((float(k)+.01+vSt.x*.98)/16.,vSt.y*.497+.001):
      vec2((float(k%4)+.006+vSt.x*.988)*.25,.5+(float((k-16)/4)+.01+vSt.y*.98)*.125);
    base*=linearize(texture2D(uSigns,uv).rgb);
    if(uPhase==0){
      float warm=k<16?.487:k<24?.074:.16;
      spec+=base*warm*vec3(1.032,.925,.797);
    }
  }else if(t==48){
    if(uPhase==0)spec+=base*.914;
  }else if(t>=50&&t<=55){
    vec3 map=tile(uGround,t-50,vSt);
    vec3 norm=tile(uRelief,t-50,vSt)*2.-1.;
    n=surfaceNormal(w,n,vSt,mix(vec3(0.,0.,1.),norm,.62));
    base*=linearize(map);
    if(t==52||t==51)base*=vec3(.68,.77,.796);
    if(t==55)base*=.68+.32*smoothstep(.0,.75,vSt.y);
  }else if(t==56){
    float rim=pow(1.-sat(dot(n,eye)),4.);
    vec3 r=reflect(-eye,n);
    vec3 cloud=skyLod(r,4.9);
    float variation=tile(uGround,5,w.xy*.4+w.zy*.19).b;
    base*=.23+.34*variation;
    spec+=mix(vec3(.07,.059,.056),cloud,smoothstep(.0,.46,r.y))*(.083+.074*rim);
    spec+=uDirect*lit*pow(sat(dot(r,uSun)),41.)*.42;
  }else if(t==57){
    spec+=base*.283;
  }else if(t==89){
    vec3 ground=openness(w);
    base*=bankCover(w,n,ground,vSt.x);
    lit*=1.-.81*ground.b;
    base*=.56+.44*smoothstep(.0,.44,vSt.y);
  }else if(t==86){
    vec3 weather=tile(uGround,4,w.xy*.21+w.zz*.17);
    vec3 norm=tile(uRelief,4,w.xy*.21+w.zz*.17)*2.-1.;
    n=normalize(n+.21*norm.xzy);
    base*=linearize(texture2D(uWild,vSt).rgb)*(.79+weather*.68);
    base*=vec3(.827,.89,.912);
  }else if(t==84){
    vec3 bark=texture2D(uGrove,vSt).rgb;
    base*=linearize(bark)*1.19;
  }else if(t>=64){
    int k=t-64;
    vec2 cell=vec2(float(k%4),float(k/4));
    vec2 uv=(cell+.01+.98*vSt)*.25;
    base=gl_FrontFacing?linearize(texture2D(uPanel,uv).rgb):vec3(.31,.315,.302);
    spec+=base*.094;
  }
  vec3 lighting=daylight(n,lit);
  if(t>=90||t==14||t==57){
    float shop=inGarage(w);
    if(shop>0.){
      lighting=mix(lighting,garageLight(w,n),shop);
      vec3 local=garageSpace(w);
      if(local.z< -5.997&&n.z<-.66&&t!=152){
        vec2 wallUV=(vec2(1560.,1928.)+clamp(vec2(local.x/24.+.5,1.-local.y/5.39),.002,.998)*vec2(1496.,335.))/3072.;
        vec3 bounce=texture2D(uProps,wallUV).rgb;
        lighting*=.081+1.92*bounce*bounce;
      }
    }
  }
  vec3 result=base*lighting+spec;
  result+=headlights(w)*base*.38;
  gl_FragColor=vec4(outputLight(aerial(result,w)),density);
}

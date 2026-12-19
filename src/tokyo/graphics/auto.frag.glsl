uniform sampler2D baseMap;
uniform samplerCube uProbe;
uniform samplerCube uPreviousProbe;
uniform float uProbeHistory;
uniform float uProbeWeight,satin,glassPass;
uniform vec3 paint,alloy;
uniform vec4 motion;
uniform int car;
varying vec3 world,dir,model;
varying vec4 tags;
varying vec2 texCoord;
vec3 reflection(vec3 ray,float rough){
  float h=smoothstep(-.29,.19,ray.y);
  vec3 skyCol=skyLod(ray,rough*7.5);
  vec3 base=mix(vec3(.068,.069,.07),skyCol,h);
  if(uProbeWeight>.01){
    vec3 local=readLight(textureLod(uProbe,ray,rough*6.45).rgb);
    if(uProbeHistory>.001){
      vec3 previous=readLight(textureLod(uPreviousProbe,ray,rough*6.45).rgb);
      local=mix(local,previous,uProbeHistory);
    }
    base=mix(base,local,uProbeWeight);
  }
  return base;
}
float circleLamp(vec2 p,vec2 centre,float radius){
  return 1.-smoothstep(radius-.005,radius+.003,length(p-centre));
}
void main(){
  int type=int(tags.x+.5);
  bool window=type==2||type==4;
  if(window&&glassPass>0.&&glassPass<1.5)discard;
  if(uCasting!=0){
    if(type==4)discard;
    gl_FragColor=vec4(1.);
    return;
  }
  vec3 n=normalize(dir),v=normalize(cameraPosition-world);
  n=faceforward(n,-v,n);
  vec3 r=reflect(-v,n);
  float facing=sat(dot(n,v));
  float edge=pow(1.-facing,4.);
  float ao=clamp(tags.z,.09,1.);
  float shadow=sunVisibility(world,n);
  if(glassPass>.5)shadow*=carVisibility(world,n);
  float sun=sat(dot(n,uSun))*shadow;
  float underground=insideBore(world);
  vec3 env=mix(daylight(n,shadow),tunnelLights(world)*(.74+.31*n.y),underground);
  vec3 urbanGlint=vec3(0.);
  if(uPhase==0){
    vec2 axis=vec2(cos(uLaneFrame.z),sin(uLaneFrame.z));
    vec2 at=world.xz-uLaneFrame.xy;
    vec2 road=vec2(dot(axis,at),uLaneFrame.w+dot(vec2(axis.y,-axis.x),at));
    vec3 lamp=carriageLight(road,axis,n,v,type==1?102.:61.,urbanGlint);
    env+=lamp*.76+vec3(.031,.037,.052);
  }
  float workshop=inGarage(world);
  if(workshop>0.)env=mix(env,garageLight(world,n),workshop);
  sun*=1.-max(underground,workshop);
  vec3 h=normalize(v+uSun);
  float highlight=sat(dot(n,h));
  float alpha=1.;
  vec3 c=vec3(.004,.005,.006);
  vec3 tex=tags.w>.3?linearize(texture2D(baseMap,texCoord).rgb):vec3(1.);
  vec3 head=vec3(.76,.891,1.);
  vec2 p=vec2(abs(model.x),model.y);
  float blink=motion.w*model.x>.01?1.:0.;
  float brakes=motion.z;
  // Suppress subpixel embossing instead of letting its phase crawl as the
  // car pitches. The neutral clear cover reflects the real surroundings.
  float ribMask=1.-smoothstep(.002,.009,fwidth(model.y));
  if(type==1){
    // Pigmented base, metallic flake lobe and a neutral polyurethane coat.
    vec3 pigment=linearize(paint)*vec3(.799,.895,.691);
    vec3 refl=reflection(r,mix(.129,.695,satin));
    float lambert=sat(dot(n,normalize(vec3(-.29,.72,-.61))));
    float horizon=smoothstep(-.28,.49,r.y);
    float base=.52+.28*sat(n.y)+.17*lambert;
    vec3 diffuse=pigment*(env*(.78+.22*ao)+uAmbient*(.115+.19*lambert));
    diffuse*=.69+.31*base;
    float fresnel=.046+.783*edge;
    vec3 flake=reflection(r,.46)*pigment*(.163+.47*horizon);
    vec3 clearcoat=refl*fresnel*(1.-satin*.83);
    vec3 glint=uDirect*sun*(pow(highlight,280.)*pigment*1.05+
        pow(highlight,1120.)*2.6*(1.-satin*.96));
    c=diffuse+flake+clearcoat+glint;
    if(uPhase==1&&workshop<.01){
      // The coat reflects a second, broad sky lobe. It runs across the
      // shoulders even when the narrow solar highlight leaves the frame.
      float shoulder=smoothstep(-.075,.237,r.y)*(1.-smoothstep(.248,.883,r.y));
      float clear=1.-satin*.87;
      float ribbon=pow(sat(dot(r,uSun)),41.);
      vec3 horizonColor=min(refl,vec3(2.8))*(.061+.193*edge);
      c+=clear*shoulder*horizonColor*ao;
      c+=clear*uDirect*shadow*ribbon*(.086+.534*edge);
      c+=clear*vec3(.06,.067,.075)*edge*sat(.45+n.y);
      c*=.883+.117*sat(n.y+.56);
    }
    if(workshop>.01&&r.y>.05){
      // Reflection of the overhead tubes in the clear coat, corrected for
      // parallax across the bonnet. Keep highlights broad on brushed paint.
      vec3 plane=garageSpace(world+r*((7.256-world.y)/r.y));
      float band=abs(abs(plane.x)-2.29);
      float lamp=1.-smoothstep(4.38,4.52,abs(plane.z));
      float shine=1.-smoothstep(.041,.134+satin*.41,band);
      c+=vec3(.88,.896,.85)*lamp*shine*workshop*(.127+.59*edge)*(1.-satin*.88);
    }
    c*=1.-underground*.279;
    c*=1.-.225*(1.-sat(n.y))*sun;
    c*=pow(ao,.97)*(.5+.5*smoothstep(.06,.55,model.y));
  }else if(window){
    if(type==4&&glassPass<1.)discard;
    vec3 refl=reflection(r,.078);
    float f=.039+.82*pow(1.-facing,4.65);
    vec3 smoke=type==4?vec3(.032,.044,.052):vec3(.006,.012,.019);
    float trans=type==4?.85:.52;
    alpha=glassPass>1.5?1.-trans*(1.-f):1.;
    c=smoke+refl*(f+.024)*.86/alpha+pow(highlight,900.)*sun*uDirect*.72;
    c*=.66+.34*ao;
  }else if(type==5||type==6||type==8||type==9||type==10){
    float rough=type==5?.135:type==8?.30:.51;
    vec3 refl=reflection(r,rough);
    vec3 metal=type==8?linearize(alloy):type==9?vec3(.256,.22,.201):
          type==10?vec3(.539,.021,.012):type==5?vec3(.68,.67,.65):vec3(.205,.216,.225);
    c=metal*(env*.45+refl*(.69+edge*.2));
    if(type==9)c*=.82*tex;
    if(type==10)c=metal*env+refl*.045;
    c+=uDirect*sun*pow(highlight,104.)*.82;
    if(type==5&&car==0&&model.z< -1.78)c+=head*uLamps.x*.49;
    c*=ao;
  }else if(type==7||type==19){
    c=type==19?tex*.83:vec3(.023,.024,.026)*(.81+.19*tex.g);
    c*=env;
    c+=vec3(.012,.014,.015)*(.4+edge);
    c*=ao*(.25+.75*smoothstep(.0,.22,model.y));
  }else if(type==11||type==15){
    float beam=1.;
    float trim=0.;
    if(car==1){
      beam=circleLamp(p,vec2(.498,.652),.041)+circleLamp(p,vec2(.634,.654),.034)*.081;
    }else if(car==2){
      beam=circleLamp(p,vec2(.428,.573),.046)+circleLamp(p,vec2(.542,.573),.046);
      trim=step(.645,p.x);
    }else if(car==3){
      beam=circleLamp(p,vec2(.67,.665),.043);
      beam+=step(.74,p.x)*step(.68,fract((p.x-.34*p.y)*31.))*.41;
    }else if(car==4){
      beam=circleLamp(p,vec2(.526,.702),.084);
      trim=step(.654,p.x);
    }else if(car==5)beam=.57;
    float ridge=.012+(.013*sin(model.x*711.)+.014*sin(model.y*495.))*ribMask;
    c=vec3(.012,.015,.019)+reflection(r,.206)*.317+ridge;
    c+=head*beam*(.079+uLamps.x*2.76);
    if(trim>.5)c=vec3(.38,.076,.009)*(.68+1.5*blink)+ridge*.18;
    c*=.72+.28*ao;
  }else if(type==12||type==13){
    float ring=1.;
    float bezel=0.;
    float depth=.88;
    float ridge=.5;
    float running=type==13?0.:uLamps.x*.117;
    if(car==1&&type==12){
      bool inner=p.x<.541;
      vec2 centre=inner?vec2(.449,.823):vec2(.645,.847);
      vec2 delta=(p-centre)/(inner?vec2(.070,.076):vec2(.091,.097));
      float radius=length(delta);
      float aa=clamp(fwidth(radius)*.63,.019,.204);
      float groove=smoothstep(.587-aa,.63+aa,radius)*(1.-smoothstep(.826-aa,.87+aa,radius));
      float iris=1.-smoothstep(.18-aa,.38+aa,radius);
      ring=.043+1.146*groove+.156*iris;
      depth=.287+.659*groove+.456*iris;
      bezel=smoothstep(.87-aa,.997+aa,radius);
      ridge=.5+.5*sin(radius*87.)*(1.-smoothstep(.027,.061,aa));
      running*=1.68;
    }else if(car==5&&p.x>.58){
      float d=length(p-vec2(.775,.875));
      ring=.113+.89*smoothstep(.046,.065,d);
      bezel=smoothstep(.076,.089,d);
    }
    float stripe=.863+.137*cos(model.y*1124.)*ribMask;
    vec3 ruby=vec3(.185,.0028,.0049)*stripe*depth*(.834+.376*ridge);
    c=ruby*(env+.126);
    if((car==2||car==4)&&tags.w>.3)c=mix(c,tex*env,.71);
    c+=vec3(1.,.008,.001)*(running+brakes*1.326)*ring;
    c+=vec3(.56,.118,.026)*brakes*brakes*.34*ring;
    c=mix(c,vec3(.021,.004,.003),bezel*.874);
    c+=reflection(r,.139)*(.059+.241*edge);
  }else if(type==14){
    vec3 amber=vec3(.403,.074,.007);
    if(car==1&&model.z>1.97)amber=vec3(.103,.007,.004);
    c=amber*(.056+env*ao)+vec3(2.,.569,.042)*blink;
    c+=reflection(r,.17)*.055;
  }else if(type==17){
    vec3 tint=mix(vec3(1.),linearize(paint),smoothstep(.027,.26,tex.r));
    c=tex*tint*env+reflection(r,.29)*(.048+.45*edge);
    c*=ao;
    c+=headlights(world)*.15;
  }else if(type==18){
    c=model.z>0.?vec3(.59,.014,.006):vec3(.68,.75,.82);
    c*=.13+.75*tex+1.06*brakes;
    if(blink>0.)c=vec3(1.83,.43,.027);
  }else if(type>=20){
    // The driver's fabric, enamel and visor carry their own swatches in
    // the otherwise unused UV and blue channels. No additional texture.
    vec3 dye=linearize(vec3(texCoord,tags.z));
    c=dye*env*(.68+.16*n.y)+.003*env;
    if(type==20)c+=vec3(.015,.019,.026)*(.18+edge);
    else{
      bool visor=type==22;
      vec3 reflected=reflection(r,visor?.081:.214);
      c+=reflected*(visor?vec3(.256,.208,.151):vec3(.052))*(1.+2.7*edge);
      c+=uDirect*sun*pow(highlight,visor?510.:194.)*.84;
    }
    // The open two-seater sees the full sky. A roof cuts most of that
    // hemisphere off even if direct sunlight reaches the windshield.
    if(car!=5)c*=.45+.17*sun;
  }else{
    if(type==3)c=tags.w>.3?tex*.68:vec3(.042,.049,.058);
    if(type==16)c=tex*vec3(.031,.032,.033);
    c=(c*env+.006*env+.005*edge)*ao;
  }
  if(uPhase==0)c+=urbanGlint*ao*(type==1?1.88-satin*1.72:window?.77:.119);
  gl_FragColor=vec4(outputLight(aerial(c,world)),alpha);
}

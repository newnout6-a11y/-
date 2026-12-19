uniform sampler2D uWear;
vec4 puff(vec2 uv,vec4 data,vec3 w,float clearance){
  vec2 p=uv*2.-1.;
  float rr=dot(p,p);
  if(data.z>1.5&&data.z<2.5){
    float core=1.-smoothstep(.07,1.,abs(p.y));
    float tip=1.-smoothstep(.37,1.,abs(p.x));
    vec3 fire=mix(vec3(1.,.157,.023),vec3(1.,.913,.482),core*tip);
    return vec4(fire,sat(core*tip*data.y*1.5));
  }
  if(data.z>.5&&data.z<1.5){
    float hot=exp(-rr*4.);
    return vec4(mix(vec3(.237,.313,.91),vec3(.96,.917,.846),hot),hot*data.y);
  }
  // The same two noise octaves are anchored to the puff throughout its
  // life. Filtering the fine field prevents a white fizz under the camera.
  float seed=data.w;
  vec2 st=p*.084+vec2(seed*1.754,seed*3.17)-vec2(.013,.027)*data.x;
  vec2 dx=dFdx(st),dy=dFdy(st);
  vec2 field=textureGrad(uWear,st,dx*6.,dy*6.).rb-.5;
  float curl=textureGrad(uWear,st.yx*2.73+field*.068,dx.yx*9.,dy.yx*9.).r-.5;
  float cloud=field.x*.53+field.y*.66+curl*.27;
  float density=1.-smoothstep(.04,.93,rr+field.y*.86+curl*.431);
  float dissolve=smoothstep(-.29,.254,cloud);
  // Fade out above the actual contact plane. Otherwise the depth test
  // slices a moving stack of horizontal edges through the smoke.
  float above=smoothstep(.009,.246,clearance+data.x*(uv.y-.5));
  float opacity=density*dissolve*data.y*above;
  float back=pow(sat(dot(normalize(w-cameraPosition),uSun)),6.);
  float light=.777+.63*cloud+.23*p.y;
  vec3 ambient=uAmbient*1.36;
  vec3 sun=uDirect*(.093+.194*back);
  vec3 albedo=data.z>2.5?vec3(.74,.467,.231):vec3(.869,.94,1.);
  vec3 c=albedo*(ambient+sun)*light;
  return vec4(outputLight(c),sat(opacity*.648));
}

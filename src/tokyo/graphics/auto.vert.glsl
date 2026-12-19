attribute vec4 color;
uniform vec4 hubs;
uniform vec4 tyreAngles;
uniform vec2 wheelSteer;
uniform vec4 lean;
varying vec3 world,dir,model;
varying vec4 tags;
varying vec2 texCoord;
mat2 turn(float a){
  float c=cos(a),s=sin(a);
  return mat2(c,s,-s,c);
}
void main(){
  vec3 p=position,n=normal;
  tags=vec4(floor(color.x*31.875+.5),floor(color.y*7.96875+.5),color.zw);
  texCoord=uv;
  if(tags.y>.5){
    float side=mod(tags.y,2.)<.5?1.:-1.;
    bool front=tags.y<2.5;
    vec3 pivot=vec3(hubs.z*side,hubs.w,front?hubs.x:hubs.y);
    p-=pivot;
    float angle=front?(side<0.?tyreAngles.x:tyreAngles.y):(side<0.?tyreAngles.z:tyreAngles.w);
    // The caliper steers with the upright but stays fixed to it.
    mat2 spin=turn(tags.x==10.?0.:-angle);
    p.yz=spin*p.yz;n.yz=spin*n.yz;
    if(front){
      mat2 steer=turn(side<0.?wheelSteer.x:wheelSteer.y);
      p.xz=steer*p.xz;n.xz=steer*n.xz;
    }
    p+=pivot;
    p.y+=lean.w;
  }else{
    p.y-=.39;
    mat2 roll=turn(lean.x);
    mat2 pitch=turn(lean.y);
    p.xy=roll*p.xy;n.xy=roll*n.xy;
    p.yz=pitch*p.yz;n.yz=pitch*n.yz;
    p.y+=.39+lean.z;
  }
  // Optics and body trim use the authored coordinates before suspension travel.
  model=position;
  dir=mat3(modelMatrix)*n;
  world=(modelMatrix*vec4(p,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}

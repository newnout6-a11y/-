import { ShaderMaterial, DoubleSide, AdditiveBlending } from 'three'
import type { Light } from './light'
import air from './air.glsl?raw'
import city from './city.glsl?raw'

export function surfaceMaterials(light:Light) {
  const solid=new ShaderMaterial({
    uniforms:light,side:DoubleSide,alphaToCoverage:true,
    vertexShader:`
      attribute vec4 tint;
      uniform float uTime;
      varying vec4 shade;
      varying vec3 vNorm,w;
      varying vec2 vSt;
      void main(){
        shade=tint;vSt=uv;
        vNorm=mat3(modelMatrix)*normal;
        w=(modelMatrix*vec4(position,1.)).xyz;
        if(tint.a==88.){
          float blade=(sin(1.56*uTime+w.x*.38+w.z*.21)+.57*sin(2.16*uTime+w.z*.79));
          w.x+=blade*.047*max(.0,tint.r-.48);
        }else if(floor(tint.a)==85.){
          vec2 view=cameraPosition.xz-w.xz;
          w.xz+=vec2(view.y,-view.x)*normal.x/max(.001,length(view));
          vNorm.x=sign(normal.x);
        }else if(floor(tint.a)==83.||tint.a==60.||tint.a==61.){
          // A broad gust moves a branch as a whole. Fine motion only
          // affects the blades, avoiding a visible crack where stems fork.
          float wave=sin(.91*uTime+w.x*.33+w.z*.28)+.57*sin(1.37*uTime+w.z*.31);
          float gust=(tint.a==61.?.012:tint.a==60.?.026:.036)*wave;
          w.x+=gust;
          w.z+=gust*.39;
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader:air+city
  })
  const halos=new ShaderMaterial({
    uniforms:light,transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:`
      attribute vec4 bulb;
      uniform float uPixels,uTime;
      varying vec3 hue;
      void main(){
        vec4 local=modelViewMatrix*vec4(position,1.);
        float size=abs(bulb.w)*uPixels*projectionMatrix[1][1]*.5/max(1.,-local.z);
        gl_Position=projectionMatrix*local;
        gl_Position.z-=.002;
        gl_PointSize=clamp(size,2.,256.);
        hue=bulb.rgb*smoothstep(0.,2.5,size)*(1.-smoothstep(180.,460.,-local.z));
        if(bulb.w<0.)hue*=smoothstep(.25,.4,sin(uTime*3.+position.y*.015));
      }`,
    fragmentShader:`
      varying vec3 hue;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float s=length(p);
        float power=pow(max(0.,1.-s*2.),4.);
        power+=.95*exp(-s*s*750.)+.34*exp(-abs(p.y)*130.-abs(p.x)*9.);
        gl_FragColor=vec4(hue*power,1.);
      }`
  })
  return {solid,halos}
}
export type Materials=ReturnType<typeof surfaceMaterials>

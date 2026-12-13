import * as T from 'three'
import { rgb, type Vec } from './geometry'
import type { Common } from './atmosphere'

export class Lights {
  private coords: number[] = []
  private colors: number[] = []
  private data: number[] = []
  add(p: Vec, color: number, diameter: number, power: number, blink = 0) {
    this.coords.push(p.x, p.y, p.z)
    this.colors.push(...rgb(color).toArray())
    this.data.push(diameter, power, blink)
  }
  build(common: Common) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.coords, 3))
    g.setAttribute('light', new T.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('params', new T.Float32BufferAttribute(this.data, 3))
    const m = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { ...common, viewportH: { value: 720 }, intensity: { value: 1 } },
      vertexShader: `
        attribute vec3 light,params;
        varying vec3 col;
        uniform float uTime, viewportH, intensity;
        void main(){
          vec4 view=modelViewMatrix*vec4(position,1.);
          float span=max(0.,-view.z);
          float blink=params.z>0.?mix(.13,1.,smoothstep(.28,.94,sin(uTime*3.+position.x))):1.;
          col=light*params.y*intensity*blink*(1.-smoothstep(76.,315.,length(view.xyz)));
          view.z+=min(.55,params.x*.032);
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp(params.x*viewportH*.5*projectionMatrix[1][1]/max(.2,span),1.,700.);
        }`,
      fragmentShader: `
        varying vec3 col;
        void main(){
          vec2 uv=gl_PointCoord-.5;
          float r=length(uv)*2.;
          float body=pow(max(0.,1.-r),3.);
          float core=.65*exp(-r*14.)+.12*body;
          float flare=exp(-abs(uv.y)*115.)*max(0.,.5-abs(uv.x))*.43;
          gl_FragColor=vec4(col*(core+flare),1.);
        }`,
    })
    const points = new T.Points(g, m)
    points.frustumCulled = false
    points.renderOrder = 104
    return points
  }
}

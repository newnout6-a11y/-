import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { BRIDGE, ENTRY, EXIT, HAIRPIN, road } from '../simulation/track'
import { at, Batch, V, type Vec } from './geometry'
import { shared, type Common } from './atmosphere'
import type { Lights } from './glow'

// Blender 4.3 engineering modules. No external decoders or remote assets.
// If loading fails, the original procedural bridge, beacon and bore stay playable.
const parts = ['Sail', 'Control', 'Throat', 'Vault', 'Lift', 'Launch', 'Terminal', 'Hoist'] as const
type Part = (typeof parts)[number]
type Library = Record<Part, T.BufferGeometry>
let templates: Library | undefined
let loading: Promise<void> | undefined
export const hasQuay = () => !!templates
async function decode() {
  const response = await fetch('/quay/north.glb', { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('North Quay GLB: ' + response.status)
  const { scene } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')
  const kit = {} as Library
  for (const name of parts) {
    const node = scene.getObjectByName(name)
    if (!(node instanceof T.Mesh) || !node.geometry.attributes.uv || !node.geometry.attributes.color)
      throw new Error('Missing North Quay component: ' + name)
    kit[name] = node.geometry
  }
  templates = kit
}

export async function loadQuay(): Promise<void> {
  if (typeof window === 'undefined' || templates) return
  if (!loading) {
    loading = decode().catch((error) => {
      console.warn('North Quay: using procedural scenery instead', error)
      loading = undefined
    })
  }
  return loading
}

function finish(common: Common, tunnel: boolean) {
  return new T.ShaderMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    uniforms: { ...common, sunken: { value: tunnel } },
    vertexShader: shared + /* glsl */ `
      varying vec3 p, N, paint;
      varying float finishID, deckY;
      uniform bool sunken;
      void main(){
        mat4 model = modelMatrix;
        #ifdef USE_INSTANCING
          model = model * instanceMatrix;
        #endif
        p=(model*vec4(position,1.)).xyz;
        deckY=position.y;
        if(sunken){
          // North Quay's entire 202 m tunnel is straight. Drape seams on the
          // exact longitudinal grade shared by the road and the car cameras.
          float s=p.z+entry+${(-at(ENTRY).z).toFixed(6)};
          p.y-=2.5*smoothstep(entry-35.,entry+60.,s)*(1.-smoothstep(exitS-60.,exitS+42.,s));
        }
        N=normalize(mat3(model)*normal);
        paint=pow(max(color.rgb,vec3(0.)),vec3(.455));
        finishID=uv.x;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: shared + /* glsl */ `
      varying vec3 p, N, paint;
      varying float finishID, deckY;
      float channel(float x, float w){
        float f=abs(fract(x)-.5), aa=min(.45,.55*fwidth(x));
        return 1.-smoothstep(w-aa,w+aa+.002,f);
      }
      void main() {
        vec3 eye = normalize(cameraPosition-p);
        vec3 n=normalize(N)*sign(dot(N,eye));
        vec2 st=abs(n.y)>.72?p.xz:vec2(abs(n.x)>.68?p.z:p.x,p.y);
        vec4 coarse=texture2D(uNoise, st*vec2(.051,.024));
        vec4 fine=texture2D(uNoise, st*vec2(.203,.127));
        float fleck=(fine.g-.5)*.19+(fine.a-.5)*.082;
        float patina=smoothstep(.52,.82,texture2D(uNoise, st*vec2(.214,.017)).r+.075*(fine.b-.5));
        float fres=pow(1.-sat(dot(n,eye)),3.);
        vec3 key=normalize(vec3(-.34,.47,-.87));
        float facing=sat(dot(n,key));
        vec3 irradiance=vec3(.43,.51,.59)+n.y*vec3(.249,.267,.266)+vec3(.45,.331,.231)*facing;
        float indoors=roofAt(p);
        float sodium=.5+.5*cos((p.z+474.)*.6220975);
        float wash=.42+.58*sodium;
        float head=beams(p);
        float glare=pow(sat(dot(reflect(-eye,n),key)),32.);
        vec3 c=paint;
        if(abs(finishID-3.)<.4) {
          // Reflective glazing with darker spandrel and an occupied service floor.
          float line=smoothstep(23.45,23.64,deckY)*(1.-smoothstep(25.41,25.54,deckY));
          line=max(line,.72*smoothstep(17.94,18.34,deckY)*(1.-smoothstep(19.38,19.62,deckY)));
          c=mix(vec3(.07,.128,.156),paint*(.42+.14*coarse.g),line)+glare*.39+fres*.187;
        } else if(abs(finishID-4.)<.4||abs(finishID-5.)<.4||abs(finishID-9.)<.4){
          c*=1.22;
        } else {
          if(abs(finishID-6.)<.4){
            // Glazed ceramic panels with an actual scale, stained sealant and
            // a continuously moving highlight at windshield height.
            vec2 tile=vec2(p.z/1.17,deckY/.335);
            float grout=max(channel(tile.x,.006),channel(tile.y,.014));
            c*=.994-.209*grout+.05*(hash(floor(tile+.5))-.5);
            c*=1.-.16*patina;
            c+=vec3(.23,.169,.105)*pow(sat(1.-abs(deckY-2.1)*.68),3.)*wash;
          } else if(abs(finishID-2.)<.4) {
            float seam=max(channel(st.x/3.3,.0046),channel(st.y/1.74,.0077));
            float socket=1.-smoothstep(.027,.058,length((fract(st/vec2(1.65,.87))-.2)*vec2(1.65,.87)));
            c*=1.-.18*patina-.36*seam-.23*socket;
          } else if(finishID<1.5){
            c=mix(c,vec3(.33,.213,.149),patina*.246);
            c+=vec3(.062,.079,.095)*fres+.31*glare;
          }
          float grime=.78+.22*smoothstep(.15,2.13,deckY);
          vec3 lit=mix(irradiance,vec3(.43,.351,.272)+vec3(.52,.395,.236)*wash,indoors);
          lit+=vec3(.255,.277,.282)*head;
          c*=grime*lit*(1.+fleck+.18*(coarse.r-.5));
          c+=indoors*(vec3(.136,.094,.049)*wash+vec3(.064,.092,.115)*fres);
          if(abs(finishID-7.)<.4) c=mix(c,paint,.76);
        }
        gl_FragColor=vec4(haze(c,p),1.);
      }`,
  })
}

const STAYS = [BRIDGE.start + 12, 518, 673, BRIDGE.end - 19]
export type CraneBerth = [[number, number], number, number]
export function quayStructures(common: Common, lights: Lights, material: T.Material, cranes: CraneBerth[]) {
  const kit = templates
  if (!kit) return undefined
  const clean = finish(common, false), bore = finish(common, true)
  const group = new T.Group()
  type Placement = [Vec, number, number?]
  const objects: { part: T.InstancedMesh; interior: boolean }[] = []
  function place(name: Part, mounts: Placement[], tunnel = false) {
    const mesh = new T.InstancedMesh(kit![name], tunnel ? bore : clean, mounts.length)
    mesh.name = 'North Quay / ' + name
    const matrix = new T.Matrix4()
    mounts.forEach(([p, h, scale = 1], i) => {
      matrix.makeRotationY(-h)
      if (scale !== 1) matrix.scale(V(scale, scale, scale))
      mesh.setMatrixAt(i, matrix.setPosition(p))
    })
    mesh.computeBoundingSphere()
    // Enlarge to cover the vertex displacement on the tunnel's slope.
    if (tunnel) mesh.boundingSphere!.radius += 2.51
    group.add(mesh)
    objects.push({ part: mesh, interior: name === 'Vault' || name === 'Lift' })
  }
  place('Launch', [[at(19), road(19).h]])
  // Independent culling cells share one decoded geometry. A single global
  // instance batch would draw off-camera cranes in every reflection pass.
  for (const [[x, z], h, scale] of cranes) {
    const base = V(x, -3, z)
    place('Terminal', [[base, h, scale]])
    const frame = new Batch().frame(base, h)
    for (const side of [-1, 1]) {
      lights.add(frame.point(-1.34 * scale, 39.78 * scale, 5 * side * scale), 0xff4d26, 6.82 * scale, 1.35, 1)
      lights.add(frame.point(41.1 * scale, 23.04 * scale, 5 * side * scale), 0xff4d26, 4.97 * scale, 1.08, 1)
      lights.add(frame.point(12.28 * side * scale, 1.1, 0), 0xffbf89, 4.3, 0.67)
    }
    lights.add(frame.point(14.52 * scale, 16.77 * scale, 3.79 * scale), 0xffcc85, 9.3 * scale, 1.05)
  }
  const apex = HAIRPIN + 65
  place('Hoist', [[at(apex, -20), road(apex).h]])
  const yard = new Batch().local(apex, -20)
  lights.add(yard.point(-1.5, 26.97, 0), 0xff4826, 7, 1.27, 1)
  lights.add(yard.point(21.19, 10.55, 0), 0xffcca3, 8.2, 1.17)
  lights.add(yard.point(4.09, 11.67, 2.83), 0xffbb78, 7.7, 0.98)
  const bed = (s: number): Placement => [at(s).setY(0), road(s).h]
  const support = new Batch()
  for (const station of STAYS) {
    place('Sail', [[at(station), road(station).h]])
    const foot = new Batch().local(station)
    for (const side of [-1, 1]) {
      lights.add(foot.point(side * 1.53, 36.81, -4.38), 0xff4827, 7, 1.03, 1)
      lights.add(foot.point(side * 10.4, 6.34, 2.59), 0xf1efdd, 6, 0.82)
      lights.add(foot.point(side * 9.52, 2.61, 3.6), 0xffad67, 4, 0.77)
      // Each cable terminates on the curved deck outside the crash rail.
      for (const direction of [-1, 1]) for (let i = 0; i < 9; i++) {
        const s = station + direction * (12.5 + i * 6.31)
        if (s < BRIDGE.start - 3 || s > BRIDGE.end + 3) continue
        const anchor = at(s, side * 10.63, 1.17)
        const head = foot.point(side * (6.14 - i * 0.515), 22.37 + i * 1.47, -2.13 - i * 0.235 + direction * 0.93)
        support.bar(anchor, head, 0.069, 0x7e9096, 0, 5)
        support.bar(anchor, anchor.clone().lerp(head, 0.074), 0.139, 0x333e45, 0, 6)
        support.local(s, side * 10.63)
        support.box(0, 0.5, 0, 0.54, 1.49, 0.864, 0x445966)
        support.box(0, 1.14, 0, 0.58, 0.18, 0.91, 0xee6d32, 6)
      }
    }
    lights.add(foot.point(0, 21.01, -0.68), 0xcde9f8, 6, 0.65)
  }
  for (let j = 0; j < 112; j++) {
    const x = BRIDGE.start + ((BRIDGE.end - BRIDGE.start) * j) / 112
    const z = BRIDGE.start + ((BRIDGE.end - BRIDGE.start) * (j + 1)) / 112
    for (const side of [-1, 1]) {
      support.quad(at(x, side * 8.76, -0.044), at(z, side * 8.76, -0.044), at(z, side * 11.15, -0.044), at(x, side * 11.15, -0.044), 0x646974)
      support.quad(at(x, side * 11.15, -0.044), at(z, side * 11.15, -0.044), at(z, side * 11.15, -1.24), at(x, side * 11.15, -1.24), 0x415765)
      support.bar(at(x, side * 11, 0.05), at(x, side * 11, 1.24), 0.044, 0x74848a)
      support.bar(at(x, side * 11, 1.22), at(z, side * 11, 1.22), 0.061, 0x819398)
      if (j % 9 === 1) {
        support.local(x, side * 9.13)
        support.rod([0, 0, 0], [0, 5.8, 0], 0.119, 0x3d505f, 0, 6, 0.064)
        support.box(-side * 0.24, 5.8, 0, 0.74, 0.197, 1.127, 0x19262d)
        support.box(-side * 0.29, 5.69, 0, 0.56, 0.097, 0.991, 0xffe5ba, 1)
        lights.add(support.point(-side * 0.36, 5.54, 0), 0xffbd7b, 8, 1.01)
      }
    }
  }
  const wires = support.mesh(material)
  group.add(wires)
  place('Throat', [bed(ENTRY), [bed(EXIT)[0], road(EXIT).h + Math.PI]], true)
  place('Vault', Array.from({ length: 20 }, (_, i) => bed(ENTRY + 5.05 + i * 10.1)), true)
  place('Lift', Array.from({ length: 5 }, (_, i) => bed(ENTRY + 20.2 + i * 40.4)), true)
  place('Control', [[V(508, 0, -81), Math.PI * 0.39]])
  lights.add(V(508, 36.6, -81), 0xff5934, 7.9, 1.37, 1)
  for (let j = 0; j < 12; j++) {
    const q = j * Math.PI / 6
    lights.add(V(508 + Math.sin(q) * 8.55, 26.91, -81 + Math.cos(q) * 8.5), 0xffbd79, 6, 0.57)
  }
  for (const k of [-1, 1]) {
    lights.add(at(ENTRY - 4.1, k * 21, 23.06), 0xff4820, 5, 1.2, 1)
    lights.add(at(ENTRY - 1, k * 3.75, 6.23), 0x82ffbf, 2.35, 0.66)
    for (let i = 0; i < 20; i++) {
      const s = ENTRY + 5.05 + i * 10.1
      lights.add(at(s - 1.27, k * 5.19, 6.54), 0xffbf76, 8.3, 0.71)
      lights.add(at(s - 0.13, k * 7.43, 5.17), 0xffac62, 5.9, 0.58)
      if (i % 4 === 1) lights.add(at(s + 5.05, k * 8.34, 3.69), 0x75ffdc, 3.66, 0.69)
    }
  }
  const midspan = at((BRIDGE.start + BRIDGE.end) / 2)
  const channel = at((ENTRY + EXIT) / 2)
  return {
    group,
    cull(camera: Vec, quality: number) {
      const range = 317 + quality * 42
      wires.visible = midspan.distanceTo(camera) < range + 259
      // Interior hardware cannot be seen through the portal from the return
      // road. Permit a wide approach for chase and orbit cameras.
      const inSight = Math.abs(camera.x - channel.x) < 94 && Math.abs(camera.z - channel.z) < 310
      for (const { part, interior } of objects) {
        const sphere = part.boundingSphere!
        part.visible = (!interior || inSight) && sphere.center.distanceTo(camera) - sphere.radius < range
      }
    },
  }
}

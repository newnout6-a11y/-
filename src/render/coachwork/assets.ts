import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { CarId } from '../../physics/cars'

// Explicit Vite URLs: these five local binaries are hashed & cached, with no
// texture fetches, external decoders, requests to a CDN or per-car downloads.
export const modelSources = [
  new URL('./kestrel.glb', import.meta.url),
  new URL('./kestrel-traffic.glb', import.meta.url),
  new URL('./mica.glb', import.meta.url),
  new URL('./mica-traffic.glb', import.meta.url),
  new URL('./instruments.glb', import.meta.url),
] as const

type ReadAsset = (path: URL) => Promise<ArrayBuffer>
let active = new Map<string, T.BufferGeometry>()
let inFlight: Promise<void> | undefined

const request: ReadAsset = async (url) => {
  const response = await fetch(url)
  if (!response.ok) throw Error('Coachwork HTTP ' + response.status + ': ' + url.pathname)
  return response.arrayBuffer()
}
const prefix = (car: CarId, detail: boolean) =>
  (car === 'volna' ? 'Kestrel' : 'Mica') + (detail ? 'Driver' : 'Traffic')
export function component(name: string) {
  const part = active.get(name)
  if (!part) throw Error('Call preloadCarModels() before requesting ' + name)
  return part
}

async function decode(read: ReadAsset) {
  const loader = new GLTFLoader()
  const next = new Map<string, T.BufferGeometry>()
  await Promise.all(modelSources.map(async (url) => {
    const gltf = await loader.parseAsync(await read(url), '')
    gltf.scene.traverse((part) => {
      if (!(part instanceof T.Mesh)) return
      const g = part.geometry as T.BufferGeometry
      if (!g.getAttribute('_style') || !g.getAttribute('color') || !g.getAttribute('normal') || !g.index)
        throw Error('Incomplete vehicle mesh: ' + part.name)
      // Blender maps X-right Z-up to game X-right Y-up. All vertex coordinates
      // are already in metres relative to the actual wheel / chassis pivots.
      g.setAttribute('style', g.getAttribute('_style'))
      g.setAttribute('tint', g.getAttribute('color'))
      g.deleteAttribute('_style')
      g.deleteAttribute('color')
      if (next.has(part.name)) throw Error('Duplicate vehicle part: ' + part.name)
      next.set(part.name, g)
      for (const m of Array.isArray(part.material) ? part.material : [part.material]) m.dispose()
    })
  }))
  for (const car of ['briz', 'volna'] as const)
    for (const detail of [false, true])
      for (const part of ['Body', 'Glass', 'Lights', ...(detail ? ['Bonnet'] : [])]) {
        const name = prefix(car, detail) + part
        if (!next.has(name)) throw Error('Missing vehicle part: ' + name)
      }
  for (const name of [
    'Wiper', 'WingHousings', 'Fascia', 'Seats', 'TrafficSeats', 'Yoke',
    'FullRotor', 'FullTyre', 'FullRim', 'FullCaliper',
    'LightRotor', 'LightTyre', 'LightRim', 'LightCaliper',
  ])
    if (!next.has(name)) throw Error('Missing coachwork component: ' + name)
  active = next
}
export function preloadCarModels(read: ReadAsset = request) {
  return (inFlight ??= decode(read).catch((cause) => {
    inFlight = undefined
    throw cause
  }))
}
export function coachbuild(car: CarId, detail: boolean) {
  const name = prefix(car, detail)
  return {
    chassis: component(name + 'Body'),
    optics: component(name + 'Lights'),
    windows: component(name + 'Glass'),
    hood: component(prefix(car, true) + 'Bonnet'),
  }
}

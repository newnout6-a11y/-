// Verify what Three actually decodes; no browser, WebGL or network required.
import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const binary = await readFile(new URL('../../public/quay/north.glb', import.meta.url))
const data = binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.length)
const { scene } = await new GLTFLoader().parseAsync(data, '')
const modules = ['Sail', 'Control', 'Throat', 'Vault', 'Lift', 'Launch', 'Terminal', 'Hoist']
let count = 0
for (const name of modules) {
  const mesh = scene.getObjectByName(name)
  assert(mesh?.isMesh, 'missing module: ' + name)
  assert(mesh.matrix.equals(mesh.matrix.clone().identity()), name + ' must use the authoring origin')
  const g = mesh.geometry
  const { position, uv, color, normal } = g.attributes
  assert(position.count === color.count && position.count === uv.count && position.count === normal.count)
  assert(g.index && g.index.count % 3 === 0)
  for (const i of g.index.array) assert(i >= 0 && i < position.count)
  for (const attr of [position, color, normal, uv]) assert(attr.array.every(Number.isFinite))
  for (let i = 0; i < position.count; i++) {
    const m = uv.getX(i)
    assert(Number.isInteger(m) && m >= 0 && m <= 10, name + ' has an unknown surface')
    if (!['Control', 'Hoist', 'Terminal'].includes(name) && Math.abs(position.getX(i)) < 7.7) {
      const y = position.getY(i)
      assert(y < 0 || y > 4.5, name + ' intrudes on the road')
    }
  }
  count += g.index.count / 3
  console.log(name, g.index.count / 3, 'triangles')
}
console.log(modules.length, 'modules;', count, 'triangles;', binary.byteLength, 'bytes')

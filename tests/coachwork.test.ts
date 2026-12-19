import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { cars } from '../src/physics/cars'
import type { Car } from '../src/physics/vehicle'
import { commonUniforms } from '../src/render/atmosphere'
import { seat } from '../src/render/camera'
import { coachbuild, component, modelSources } from '../src/render/coachwork/assets'
import { coupeModels, preloadCarModels } from '../src/render/coupe'
import { steeringRotation } from '../src/render/interior'

const read = async (url: URL) => Uint8Array.from(await readFile(url)).buffer

function verifyMesh(g: T.BufferGeometry) {
  const n = g.getAttribute('position').count
  for (const name of ['position', 'uv', 'normal', 'style', 'tint']) {
    const attr = g.getAttribute(name)
    assert.equal(attr.count, n, name)
    assert.ok(attr.array.every(Number.isFinite), name)
  }
  assert.ok(g.index && g.index.count % 3 === 0 && g.index.array.every(i => i >= 0 && i < n))
  g.computeBoundingBox()
}

function checkMirror(root: T.Group, mirrorImage: T.Texture) {
  root.updateWorldMatrix(true, true)
  const meshes: T.Mesh[] = []
  root.traverse(o => { if (o instanceof T.Mesh) meshes.push(o) })
  const mirrors = meshes.filter(o => o.material instanceof T.ShaderMaterial && o.material.uniforms.screen?.value === mirrorImage)
  assert.equal(mirrors.length, 3)
  const mirror = mirrors.find(o => o.name === 'Rear-view mirror')!
  const nearSide = mirrors.find(o => o.name === 'Wing mirror L')!
  const cluster = meshes.find(o => o.material instanceof T.ShaderMaterial && o.material.uniforms.flip?.value === 0)!
  const ray = new T.Raycaster()
  for (const seatHeight of [0, .5, 1]) for (const seatDepth of [0, .5, 1]) {
    const eye = root.localToWorld(seat({ seatHeight, seatDepth }))
    for (const [x, y] of [[0, -.01], [-.153, .041], [.153, .041]]) {
      const readout = cluster.localToWorld(new T.Vector3(x, y, 0))
      ray.set(eye, readout.sub(eye).normalize())
      const object = ray.intersectObjects(meshes, false)[0]?.object
      assert.ok(object === cluster, JSON.stringify({ seatHeight, seatDepth, x, y, blockedBy: object?.name }))
    }
    for (const x of [-.073, 0, .073]) {
      const point = nearSide.localToWorld(new T.Vector3(x, 0, 0))
      ray.set(eye, point.sub(eye).normalize())
      const object = ray.intersectObjects(meshes, false)[0]?.object
      assert.ok(object === nearSide, JSON.stringify({ seatHeight, seatDepth, side: x, blockedBy: object?.name }))
    }
    for (const x of [-.12, 0, .12]) for (const y of [-.032, 0, .035]) {
      const point = mirror.localToWorld(new T.Vector3(x, y, 0))
      ray.set(eye, point.sub(eye).normalize())
      const hit = ray.intersectObjects(meshes, false)[0]
      assert.ok(hit?.object === mirror, JSON.stringify({ seatHeight, seatDepth, x, y, hit: hit?.object.name }))
    }
  }
}

test('Blender assets: atomic preload and retry, indexed streams, physical dimensions and traffic budget', async () => {
  await assert.rejects(preloadCarModels(async () => { throw Error('read failure') }), /read failure/)
  assert.throws(() => component('Fascia'), /preloadCarModels/)
  let files = 0
  const first = preloadCarModels(async url => { files++; return read(url) })
  assert.equal(preloadCarModels(read), first)
  await first
  assert.equal(files, modelSources.length)
  for (const id of ['volna', 'briz'] as const) {
    const high = coachbuild(id, true)!, low = coachbuild(id, false)!
    assert.ok(high && low && high.chassis !== low.chassis)
    for (const tier of [high, low]) {
      for (const g of Object.values(tier)) verifyMesh(g)
      const bounds = tier.chassis.boundingBox!.getSize(new T.Vector3())
      assert.ok(Math.abs(bounds.z - cars[id].length) < .14, JSON.stringify({ id, bounds }))
      // Width includes mirrors on the player mesh.
      assert.ok(Math.abs(bounds.x - cars[id].width) < .32)
      assert.ok(tier.hood.boundingBox!.max.z < -.8)
      assert.ok(tier.windows.getAttribute('style').array.every(s => s === 2))
    }
    assert.ok(low.chassis.index!.count < .45 * high.chassis.index!.count)
  }
  for (const part of ['Yoke', 'Wiper', 'Fascia', 'WingHousings', 'Seats', 'TrafficSeats', 'FullTyre', 'FullRotor', 'FullRim',
    'FullCaliper', 'LightTyre', 'LightRotor', 'LightRim', 'LightCaliper']) verifyMesh(component(part)!)
})

test('Assembled cars use GLBs, with independent controls, wheels, brakes and unobstructed mirrors', async () => {
  await preloadCarModels(read)
  const printed: string[] = []
  const ctx = { fillRect() {}, strokeRect() {}, arc() {}, beginPath() {}, fill() {},
    fillText(text: string) { printed.push(text) }, moveTo() {}, lineTo() {}, stroke() {},
    createLinearGradient() { return { addColorStop() {} } } }
  const prior = Object.getOwnPropertyDescriptor(globalThis,'document')
  Object.defineProperty(globalThis,'document',{ configurable: true, value: { createElement: () => ({getContext: () => ctx}) } })
  try {
    const mirror = new T.Texture()
    const u = commonUniforms()
    const build = coupeModels(u, new T.Texture(), mirror)
    for (const id of ['volna', 'briz'] as const) {
      const player = build(0xcfcdc9, true, false, 0, id)
      const traffic = build(0xec9841, false, false, 1, id)
      assert.ok(player.body.geometry === coachbuild(id, true)!.chassis)
      assert.ok(traffic.body.geometry === coachbuild(id, false)!.chassis)
      assert.ok(player.inside && player.inside.ring.geometry === component('Yoke'))
      player.inside.update(undefined, true)
      checkMirror(player.inside.root, mirror)
      const car = { speed: 20, gear: 3, steerAngle: .1, rpm: 3850 } as Car
      const pose = { x: 0, y: 0, h: 0, s: 0, spin: 1.3, pitch: .026, roll: -.04 }
      player.update(pose, car, true, false)
      assert.ok(printed.includes('72') && printed.includes('3850') && printed.includes('3'))
      assert.equal(player.inside.ring.rotation.z, steeringRotation(.1))
      const wing = player.inside.root.getObjectByName('Wing mirror L')!
      assert.equal(wing.parent?.visible, false)
      assert.ok((player.root.getObjectByName('Wiper') as T.Mesh).geometry === component('Wiper'))
      assert.equal(player.material.uniforms.brake.value, 1)
      assert.equal(traffic.material.uniforms.brake.value, 0)
      for (const [i, pivot] of player.wheels.entries()) {
        const spin = pivot.children[0]
        const tyre = (spin.children[0] as T.Mesh).geometry
        assert.ok(tyre === component('FullTyre'))
        tyre.computeBoundingBox()
        assert.ok(Math.abs(tyre.boundingBox!.max.y * pivot.scale.y - cars[id].tyre) < .001)
        assert.equal(Math.abs(pivot.position.x) * 2, cars[id].track)
        assert.equal(Math.abs(pivot.position.z) * 2, cars[id].wheelbase)
        assert.equal(pivot.rotation.y, i < 2 ? -.1 : 0)
        assert.equal(spin.rotation.x, -pose.spin)
        assert.equal(pivot.children[1].rotation.x, 0)
      }
      player.update(pose, car, false, true)
      assert.ok(!player.body.visible && !player.glazing.visible && player.wheels.every(w => !w.visible))
      assert.equal(player.material.uniforms.brake.value, 0)
      assert.equal(wing.parent?.visible, true)
      const triangles = () => {
        let count = 0
        player.inside!.root.traverseVisible(o => {
          if (o instanceof T.Mesh) count += (o.geometry.index?.count ?? 0) / 3
        })
        return count
      }
      u.uHero.value = 0
      u.uQuality.value = 1
      player.update(pose, car, false)
      const high = triangles()
      assert.ok(high > 30000)
      u.uQuality.value = .57
      player.update(pose, car, false)
      assert.ok(triangles() < 2000)
      u.uHero.value = .52
      player.update(pose, car, false)
      assert.equal(triangles(), high)
      u.uHero.value = 0
      player.update(pose, car, false, true)
      player.inside.root.visible = true
      assert.ok(triangles() > high)
      u.uQuality.value = 1
    }
  } finally {
    if (prior) Object.defineProperty(globalThis, 'document', prior)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})

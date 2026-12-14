import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { BENDS, BRIDGE, ENTRY, EXIT, HALF, HAIRPIN, LENGTH, bridgeJoint, water, grip } from '../src/simulation/track'
import { dockPosition, HANGAR_S, hangar } from '../src/render/hangar'
import { landmarks } from '../src/render/landmarks'
import { at, Batch, V } from '../src/render/geometry'
import { brakingBoards } from '../src/render/harbour'
import { commonUniforms } from '../src/render/atmosphere'

test('the hairpin has a readable pair of distance boards on each braking line', () => {
  const batch = new Batch()
  brakingBoards(batch, BENDS.find(b => b.start === HAIRPIN)!)
  const mesh = batch.build()
  const style = mesh.getAttribute('style')
  const pos = mesh.getAttribute('position')
  for (const [distance, row] of [[150, 12], [100, 13], [50, 14]]) {
    const corners: T.Vector3[] = []
    for (let i = 0; i < style.count; i++)
      if (style.getX(i) === row) corners.push(V().fromBufferAttribute(pos, i))
    assert.equal(corners.length, 8)
    for (const side of [-1, 1]) {
      const centre = at(HAIRPIN - distance, side * (HALF + 0.36), 2.34)
      const face = corners.filter(p => p.distanceTo(centre) < 1.5)
      assert.equal(face.length, 4)
      assert.ok(face[0].distanceTo(face[1]) >= 2)
      assert.ok(face[0].distanceTo(face[3]) >= 1.4)
      assert.ok(new T.Box3().setFromPoints(face).getCenter(V()).distanceTo(centre) < 0.001)
    }
  }
})

test('bridge thumps follow seams on successive laps and stop at the end of the bridge', () => {
  for (const offset of [0, LENGTH, -LENGTH]) {
    assert.equal(bridgeJoint(offset + BRIDGE.start), -1)
    for (let i = 0; i < 21; i++) {
      const seam = offset + BRIDGE.start + 12 + 24 * i
      assert.equal(bridgeJoint(seam - 0.001), i - 1)
      assert.equal(bridgeJoint(seam + 0.001), i)
    }
    assert.equal(bridgeJoint(offset + BRIDGE.end + 0.01), -1)
  }
})

test('the roof dries the centre of tunnel seven and the inside hairpin remains flooded', () => {
  for (const d of [-6, 0, 6]) {
    const middle = water((ENTRY + EXIT) / 2, d)
    assert.ok(middle < 0.02)
    assert.ok(grip(middle) > grip(water(ENTRY - 10, d)) + 1)
    assert.ok(grip(middle) > grip(water(EXIT + 10, d)) + 1)
  }
  assert.ok(water(HAIRPIN, 4) - water(HAIRPIN, -4) > 0.48)
})

test('the service bay opens towards the racing line with space for the barrier', () => {
  const { origin, yaw } = dockPosition()
  const forward = V(0, 0, 1).applyAxisAngle(V(0, 1, 0), yaw)
  const toTrack = at(HANGAR_S).sub(origin)
  assert.ok(toTrack.length() > HALF + 10 + 3)
  assert.ok(forward.dot(toTrack.normalize()) > 0.9999)
})

test('sector meshes are finite, the beacon and shed are preloaded, and dock machinery moves', () => {
  // Only the printed sheet needs a canvas. The geometry and culling are real.
  const context = { fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, fill() {}, fillText() {} }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => context }) },
  })
  try {
    const common = commonUniforms()
    const model = landmarks(common, new T.MeshBasicMaterial())
    const garage = hangar(common, true)
    const bay = model.root.getObjectByName(garage.group.name)!
    assert.ok(bay)
    for (const root of [model.root, garage.group])
      root.traverse((o) => {
        if (o instanceof T.Mesh) {
          const positions = o.geometry.getAttribute('position')
          assert.ok(positions.count > 0)
          assert.ok(positions.array.every(Number.isFinite))
        }
      })
    model.update(at(BRIDGE.end), 0)
    assert.equal(bay.visible, false)
    model.update(at(HANGAR_S - 240), 0)
    assert.equal(bay.visible, true)
    const lift = bay.children.at(-1)!
    const start = lift.position.clone()
    common.uTime.value = 9
    model.update(at(HANGAR_S), 1)
    assert.ok(start.distanceTo(lift.position) > 1)
    model.update(at(HAIRPIN - 175), 0)
    const tall = model.root.children.filter(
      (o) => o instanceof T.Mesh && o.visible && new T.Box3().setFromObject(o).max.y > 28,
    )
    assert.ok(tall.length)
  } finally {
    if (original) Object.defineProperty(globalThis, 'document', original)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})

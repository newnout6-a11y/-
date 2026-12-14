import * as T from 'three'
import { courses } from '../simulation/events'
import { road } from '../simulation/track'
import { at, Batch, texture } from './geometry'

// Physical marker pairs at the same arc lengths as the timing gates. A race on
// the full circuit keeps its own markings and never draws these gantries.
export function dockCourse(material: T.Material) {
  const { start, length, gates, splits } = courses.docks
  const group = new T.Group(),
    b = new Batch()
  for (let i = 0; i <= gates; i++) {
    const s = start + (length * i) / gates
    b.local(s)
    const end = i === gates,
      big = i === 0 || end,
      split = splits.some((k) => i === k)
    for (const k of [-1, 1]) {
      const x = k * 8.58
      const h = big ? 7.63 : split ? 4.56 : 2.33
      b.box(x, h * 0.5, 0, 0.268, h, 0.305, 0x122332)
      b.box(x, h * 0.56, 0.169, 0.165, h * 0.82, 0.061, big || split ? 0xff6028 : 0x90d7de, 1)
      if (split || big) {
        b.box(x, 2.189, 0.046, 0.548, 0.362, 0.439, 0xff6830, 1)
        b.box(x, 3.011, 0.046, 0.548, 0.362, 0.439, 0xff6830, 1)
      }
    }
    if (big) {
      b.box(0, 6.76, 0, 17.43, 1.702, 0.641, 0x192b37)
      b.box(0, 5.899, 0, 17.66, 0.087, 0.755, 0xff682f, 1)
      b.box(0, 7.64, 0, 17.66, 0.087, 0.755, 0xc5dce7, 1)
      const map = texture(1536, 160, (c) => {
        c.fillStyle = '#0b1927'
        c.fillRect(0, 0, 1536, 160)
        for (const side of [0, 1236]) {
          for (let y = 0; y < 4; y++)
            for (let x = 0; x < 7; x++)
              if ((x + y) % 2 === 0) {
                c.fillStyle = end ? '#effbff' : '#ff6528'
                c.fillRect(side + x * 40, 40 * y, 40, 40)
              }
        }
        c.fillStyle = '#f3fafc'
        c.textAlign = 'center'
        c.font = 'italic 900 119px Arial'
        c.fillText(end ? 'Ф И Н И Ш' : 'С Т А Р Т', 768, 122)
      })
      const panel = new T.Mesh(new T.PlaneGeometry(15.87, 1.643), new T.MeshBasicMaterial({ map }))
      panel.position.copy(at(s - 0.328, 0, 6.76))
      panel.rotation.y = -road(s).h
      group.add(panel)
    }
  }
  group.add(b.mesh(material))
  return group
}

import * as T from 'three'
import { angle, clamp, damp, mix, smooth } from '../math'
import type { Pose } from '../physics/vehicle'
import { INTRO, type Race } from '../simulation/race'
import { elevation, grade, locate, road } from '../simulation/track'
import { V } from './geometry'

export class Rig {
  camera = new T.PerspectiveCamera(54, 16 / 9, 0.075, 610)
  cabin = false
  view: 'behind' | 'hood' | 'cabin' = 'behind'
  reduced = false
  private yaw = 0
  private speed = 0
  private jolt = 0
  private lastS = -11
  private phase = 'menu'
  private point = V()
  hero = 1
  cockpit = false

  reset() {
    this.phase = ''
    this.jolt = 0
  }

  update(r: Race, p: Pose, dt: number, time: number, aspect: number) {
    const cam = this.camera
    const reset = (Math.abs(this.lastS - p.s) > 2.85 && r.cooldown > 0.9) || r.phase !== this.phase
    this.lastS = p.s
    this.phase = r.phase
    const intro = r.phase === 'menu' ? 0 : r.phase === 'intro' ? smooth(0, INTRO, r.phaseTime) : 1
    const hero = (this.hero = 1 - intro)
    const speed = r.me.forward
    const y = elevation(p.s)
    const roadAngle = road(p.s + clamp(speed * 0.5, 6, 22)).h
    const anticipation = clamp(angle(roadAngle - p.h), -0.46, 0.46) * 0.36
    const motion = this.reduced ? 0 : 1
    this.speed = reset ? speed : damp(this.speed, speed, 4, dt)
    this.yaw = reset ? p.h : this.yaw + angle(p.h - this.yaw) * (1 - Math.exp(-dt * (this.cabin ? 35 : 9)))
    this.jolt = reset ? 0 : Math.max(r.me.hit, this.jolt * Math.exp(-7 * dt))
    const shake = (this.jolt * 0.047 + 0.004 * clamp(speed / 52)) * motion
    const w = clamp((aspect - 0.64) / 0.83)
    const orbit = -hero * (0.611 + Math.sin(time * 0.127) * 0.048 * motion)
    const h = this.yaw + orbit
    const distance = mix(
      7.02 + 0.008 * this.speed + clamp((speed - this.speed) * 0.094, -0.22, 0.41),
      mix(8.44, 7.72, w),
      hero,
    )
    const offX = hero * mix(0.057, 0.228, w)
    const offY = hero * mix(0.049, 0.07, w)
    const yShift = 0.012 * Math.sin(time * 39) * shake
    const immersion = this.view !== 'behind' ? smooth(0.65, 1, intro) : 0
    this.cockpit = immersion > 0.93
    const pos = cam.position
    pos.set(
      p.x - Math.sin(h) * distance,
      y + mix(2.49, 1.14, hero) + yShift,
      p.y * -1 + Math.cos(h) * distance,
    )
    if (intro > 0) {
      const behind = locate({ x: pos.x, y: -pos.z }, p.s - distance * intro)
      if (Math.abs(behind.d) > 7.38) {
        const delta = behind.d - clamp(behind.d, -7.38, 7.38)
        pos.x -= Math.cos(behind.h) * delta
        pos.z -= Math.sin(behind.h) * delta
      }
      pos.y += intro * (elevation(behind.s) - y)
    }
    const targetAngle = this.yaw + anticipation
    this.point.set(
      p.x + Math.sin(targetAngle) * 11,
      y + 0.31 + grade(p.s) * 11,
      -p.y - Math.cos(targetAngle) * 11,
    )
    this.point.lerp(V(p.x, y, 0.0 - p.y).add(V(0, 0.786, 0)), hero)
    if (immersion > 0) {
      const front = 0.81
      pos.lerp(
        V(
          p.x - 0.19 * Math.cos(h) + front * Math.sin(h),
          y + 1.25 + grade(p.s) * front + p.pitch * 0.34,
          -p.y - 0.19 * Math.sin(h) - front * Math.cos(h),
        ),
        immersion,
      )
      pos.y += 0.62 * Math.sin(Math.PI * immersion)
      this.point.lerp(
        V(
          p.x + Math.sin(h + 0.25 * anticipation) * 22,
          y - 0.36 + grade(p.s) * 22,
          -p.y - Math.cos(h + 0.25 * anticipation) * 22,
        ),
        immersion,
      )
    }
    pos.x += shake * Math.cos(time * 58)
    pos.y += shake * Math.sin(time * 46)
    cam.lookAt(this.point)
    cam.aspect = aspect
    const driving = 50 + 5.2 * smooth(12, 61, Math.abs(this.speed)) + immersion * 10
    const cover =
      (2 * Math.atan(Math.tan((31 * Math.PI) / 360) * clamp(1.68 / aspect, 0.81, 2.85)) * 180) / Math.PI
    cam.fov = mix(driving + Math.max(0, 1.29 - aspect) * 17, cover, hero)
    const offset = cam.view
    if (hero > 0) cam.setViewOffset(aspect, 1, -offX * aspect, -offY, aspect, 1)
    else if (offset?.enabled) cam.clearViewOffset()
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
}

import * as T from 'three'
import { angle, clamp, damp, mix, smooth } from '../math'
import type { Pose } from '../physics/vehicle'
import type { Race } from '../simulation/race'
import { INTRO } from '../simulation/events'
import type { Settings } from '../ui/storage'
import { elevation, grade, locate, road } from '../simulation/track'
import { V } from './geometry'
import { WHEEL_X } from './interior'
import { bodyLift } from './coupe'

export type CameraOptions = Pick<
  Settings,
  'camera' | 'distance' | 'shake' | 'seatHeight' | 'seatDepth' | 'fov' | 'reduced'
>
export function seat(s: Pick<CameraOptions, 'seatDepth' | 'seatHeight'>) {
  return V(WHEEL_X, 1.096 + 0.09 * s.seatHeight, 0.306 + 0.18 * s.seatDepth)
}
export class Rig {
  camera = new T.PerspectiveCamera(54, 16 / 9, 0.075, 610)
  settings: CameraOptions = {
    camera: 'behind',
    distance: 7.02,
    shake: 0.65,
    seatHeight: 0.5,
    seatDepth: 0.5,
    fov: 66,
    reduced: false,
  }
  private yaw = 0
  private speed = 0
  private jolt = 0
  private lastS = -11
  private phase = 'menu'
  private point = V()
  private lead = 0
  hero = 1
  back = false
  view: Settings['camera'] = 'behind'
  get cockpit() {
    return this.view !== 'behind' && !this.back
  }
  get cabin() {
    return this.view === 'cabin' && !this.back
  }
  reset() {
    this.phase = ''
    this.back = false
    this.jolt = this.lead = 0
  }
  update(r: Race, p: Pose, dt: number, time: number, aspect: number) {
    const cam = this.camera,
      s = this.settings
    const reset = (Math.abs(this.lastS - p.s) > 2.85 && r.cooldown > 0.9) || r.phase !== this.phase
    this.lastS = p.s
    this.phase = r.phase
    const intro = r.phase === 'menu' ? 0 : r.phase === 'intro' ? smooth(0, INTRO, r.phaseTime) : 1
    const hero = (this.hero = 1 - intro)
    const speed = r.me.forward
    const y = elevation(p.s)
    const motion = s.reduced ? 0 : s.shake
    const lateral = r.me.lateral || 0
    const slip = clamp(Math.atan2(lateral, Math.max(7, speed)), -0.52, 0.52)
    const heading = p.h + slip * 0.71 * smooth(4, 21, speed)
    const target = clamp((r.me.yawRate || 0) * 0.204, -0.104, 0.104)
    this.lead = reset ? 0 : damp(this.lead, target, 5.2, dt)
    this.speed = reset ? speed : damp(this.speed, speed, 4, dt)
    this.yaw = reset ? p.h : this.yaw + angle(heading - this.yaw) * (1 - Math.exp(-dt * 7.7))
    this.jolt = reset ? 0 : Math.max(r.me.hit, this.jolt * Math.exp(-7 * dt))
    const shake = (this.jolt * 0.046 + 0.0028 * clamp(speed / 52)) * motion
    const w = clamp((aspect - 0.64) / 0.83)
    const orbit = -hero * (0.611 + Math.sin(time * 0.127) * 0.048 * motion)
    const h = this.yaw + orbit
    const distance = mix(
      s.distance + 0.008 * this.speed + clamp((speed - this.speed) * 0.094, -0.22, 0.41),
      mix(8.44, 7.72, w),
      hero,
    )
    const pos = cam.position
    pos.set(p.x - Math.sin(h) * distance, y + mix(2.49, 1.14, hero), -p.y + Math.cos(h) * distance)
    if (intro > 0) {
      const behind = locate({ x: pos.x, y: -pos.z }, p.s - distance * intro)
      if (Math.abs(behind.d) > 7.38) {
        const delta = behind.d - clamp(behind.d, -7.38, 7.38)
        pos.x -= Math.cos(behind.h) * delta
        pos.z -= Math.sin(behind.h) * delta
      }
      pos.y += intro * (elevation(behind.s) - y)
    }
    const targetAngle = this.yaw + this.lead
    this.point.set(
      p.x + Math.sin(targetAngle) * 11,
      y + 0.31 + grade(p.s) * 11,
      -p.y - Math.cos(targetAngle) * 11,
    )
    this.point.lerp(V(p.x, y + 0.786, -p.y), hero)
    pos.x += shake * Math.cos(time * 58)
    pos.y += shake * Math.sin(time * 46)
    cam.lookAt(this.point)
    const immersion = s.camera === 'behind' ? 0 : smooth(0.64, 1, intro)
    this.view = immersion > 0.838 ? s.camera : 'behind'
    const slope = Math.atan(grade(p.s) * Math.cos(p.h - road(p.s).h))
    if (immersion > 0) {
      const cab = s.camera === 'cabin'
      const eye = cab ? seat(s) : V(-0.104, 1.135, -0.811)
      if (cab && r.me.setup?.car === 'briz') eye.multiply(V(0.922, 1.016, 0.936))
      const pose = new T.Quaternion().setFromEuler(new T.Euler(slope, -p.h, 0, 'YXZ'))
      const suspension = new T.Quaternion().setFromEuler(new T.Euler(p.pitch, 0, p.roll))
      eye.applyQuaternion(suspension)
      eye.y += bodyLift(p.s) + shake * (cab ? 0.25 : 0.53) * Math.sin(time * 41)
      eye.applyQuaternion(pose).add(V(p.x, y + 0.003, -p.y))
      pos.lerp(eye, immersion)
      pos.y += 0.62 * Math.sin(Math.PI * immersion)
      const attitude = pose.multiply(
        new T.Quaternion().setFromEuler(
          new T.Euler((cab ? -0.153 : -0.103) + p.pitch * 0.62, 0, p.roll * 0.48),
        ),
      )
      cam.quaternion.slerp(attitude, immersion)
    }
    if (this.back && hero === 0) {
      pos.set(p.x - Math.sin(p.h) * 2.46, y + 1.33, -p.y + Math.cos(p.h) * 2.46)
      cam.rotation.set(-0.069 - slope, Math.PI - p.h, 0, 'YXZ')
    }
    cam.aspect = aspect
    const driving = mix(
      50 + 5.2 * smooth(12, 61, Math.abs(this.speed)),
      this.back ? 65 : s.camera === 'cabin' ? s.fov : 66,
      immersion,
    )
    const cover =
      (2 * Math.atan(Math.tan((31 * Math.PI) / 360) * clamp(1.68 / aspect, 0.81, 2.85)) * 180) / Math.PI
    cam.fov = mix(driving + Math.max(0, 1.29 - aspect) * 17, cover, hero)
    if (hero > 0)
      cam.setViewOffset(
        aspect,
        1,
        -hero * mix(0.057, 0.228, w) * aspect,
        -hero * mix(0.049, 0.07, w),
        aspect,
        1,
      )
    else if (cam.view?.enabled) cam.clearViewOffset()
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
}

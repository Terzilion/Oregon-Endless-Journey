import * as T from 'three'
import { approach, type Drive } from './drive'
import type { Sound } from './audio'
import type { World } from './world'
import { Windshield, layer } from './windshield'
import { Instruments, screen } from './instruments'
import { buildInterior } from './interior'
import { uni } from './materials'

// Render near geometry in car-local metres with its own depth interval.
// The world camera uses the same eye quaternion on top of grade, bank and turn.
export class Cabin {
  private scene = new T.Scene()
  readonly eye = new T.PerspectiveCamera(63, 1, 0.018, 6)
  private sky = new T.HemisphereLight(0xe4f0ff, 0xa27d5c)
  private sun = new T.DirectionalLight(0xffe6c6)
  private glow = new T.PointLight(0xffaa55, 0.007, 1.14, 2)
  private instruments = new Instruments()
  private rear = new T.WebGLRenderTarget(448, 128)
  private interior = buildInterior(this.scene, this.instruments, this.rear.texture)
  private windshield = new Windshield()
  private water = layer(1024, 430)
  private glass = screen(this.water)
  private ray = new T.Raycaster()
  private pitch = 0
  private yaw = 0
  private lastSpeed?: number
  private foreAft = 0
  private glassTime = 0
  private dirty = true
  private mirrorTime = 1
  private hidden = true
  private forward = new T.Quaternion()
  get phase() {
    return this.hidden ? 0 : this.windshield.phase
  }
  constructor() {
    this.glow.position.set(0.16, -0.284, -0.495)
    this.scene.add(this.sky, this.sun, this.glow)
    this.glass.transparent = true
    this.glass.depthWrite = false
    const pane = new T.Mesh(new T.PlaneGeometry(1.605, Math.hypot(0.557, 0.446)), this.glass)
    pane.position.set(0.36, 0.028, -0.81)
    pane.rotation.x = Math.atan2(0.446, 0.557)
    this.scene.add(pane)
    this.water.scale(0.64, 0.64)
  }
  reset(rain: number, center = true) {
    this.windshield.reset(rain)
    this.dirty = true
    this.glassTime = 0
    this.mirrorTime = 1
    this.hidden = false
    if (center) this.center()
  }
  center() {
    this.pitch = this.yaw = 0
    this.lastSpeed = undefined
    this.foreAft = 0
  }
  drag(dx: number, dy: number) {
    this.yaw = T.MathUtils.clamp(this.yaw + dx * 0.0046, -Math.PI, Math.PI)
    this.pitch = T.MathUtils.clamp(this.pitch - dy * 0.0042, -1.23, 1.3)
  }
  stereoAt(x: number, y: number) {
    if (this.hidden) return
    this.ray.setFromCamera(new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.eye)
    const p = this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), 0.573), new T.Vector3())
    if (!p || Math.abs(p.y + 0.302) > 0.048 || Math.abs(p.x - 0.375) > 0.13) return
    return p.x > 0.457 ? 'next' : 'power'
  }
  orient(dt: number, visible: boolean, drive: Drive) {
    const e = this.eye.rotation
    const look = approach(-e.y, this.yaw + (visible ? 0.04 : 0), 17, dt)
    e.set(approach(e.x, this.pitch - (visible ? 0.132 : 0.077), 17, dt), -look, 0, 'YXZ')
    // Lean into the space between the seats when checking over the shoulder.
    const lean = visible ? T.MathUtils.smoothstep(Math.abs(look), 1.25, 2.85) : 0
    const speed = drive.p.v
    const accel = (speed - (this.lastSpeed ?? speed)) / Math.max(0.001, dt)
    this.lastSpeed = speed
    this.foreAft = approach(this.foreAft, T.MathUtils.clamp(accel, -10, 5) * 0.002, 6, dt)
    // Keep head motion subtle and never feed it into vehicle physics.
    const sway = visible ? 1 - lean : 0
    this.eye.position.set(
      0.355 * lean + drive.bank * 0.37 * sway,
      0.045 * lean,
      -0.062 * lean + this.foreAft * sway
    )
    return this.eye
  }
  paint(
    world: World,
    drive: Drive,
    sound: Sound,
    dt: number,
    day: number,
    visible: boolean,
    mirrors: boolean
  ) {
    const { p } = drive
    if (!visible || world.fly) {
      this.hidden = true
      return
    }
    if (this.hidden) {
      this.reset(p.rain, false)
    }
    const { renderer: r, camera: cam } = world
    const { wheel, beads, cup, paint, reflection, smoked } = this.interior
    this.eye.aspect = cam.aspect
    this.eye.fov = cam.fov
    this.eye.updateProjectionMatrix()
    this.scene.environment = world.scene.environment
    this.scene.environmentIntensity = 0.038 + 0.23 * day * day
    paint.envMap = world.scene.environment
    paint.envMapIntensity = 0.015 + 0.42 * day * day
    paint.clearcoatRoughness = 0.23 - 0.16 * p.wet
    paint.clearcoatNormalScale.setScalar(0.32 * p.wet)
    this.sky.intensity = 0.175 + day * day * 2.52
    this.sun.intensity = day * (1.85 - uni.cloud.value * 0.94)
    this.forward.copy(this.eye.quaternion).invert().premultiply(cam.quaternion).invert()
    this.sun.position.copy(uni.sunlight.value).applyQuaternion(this.forward)
    this.sun.position.y = Math.max(0.41, this.sun.position.y)
    this.glow.intensity = 0.003 + (1 - day) * 0.009
    beads.opacity = Math.min(0.92, p.rain * 1.25 + p.wet * 0.2)
    cup.visible = !!p.cup
    wheel.rotation.z = approach(wheel.rotation.z, -drive.wheelAngle * 10.4, 7, dt)
    const [brake, gas] = this.interior.pedals
    brake.rotation.x = approach(brake.rotation.x, drive.braking ? 0.17 : 0, 16, dt)
    gas.rotation.x = approach(
      gas.rotation.x,
      drive.keys.has('KeyW') || drive.keys.has('ArrowUp') ? 0.21 : 0,
      14,
      dt
    )
    this.instruments.update(drive, sound)
    if (!this.windshield.dry || p.rain > 0.001) this.glassTime += dt
    const glassHz = world.q.detail === 0 ? 24 : this.phase > 0 ? 48 : 30
    if (this.dirty || this.glassTime >= 1 / glassHz) {
      this.dirty = false
      const g = this.water
      g.clearRect(0, 0, 1600, 673)
      const tint = g.createLinearGradient(0, 0, 0, 673)
      tint.addColorStop(0, '#103b466b')
      tint.addColorStop(0.21, '#1228320a')
      tint.addColorStop(0.78, '#18334003')
      tint.addColorStop(1, '#87959526')
      g.fillStyle = tint
      g.fillRect(0, 0, 1600, 673)
      this.windshield.paint(g, p, this.glassTime, day)
      this.glass.map!.needsUpdate = true
      this.glassTime = 0
    }
    this.mirrorTime += dt
    for (const mesh of this.interior.mirrors) mesh.material = mirrors ? reflection : smoked
    if (mirrors && this.mirrorTime >= 1 / (drive.p.v > 0.1 ? 20 : 6)) {
      world.rearView(this.rear, drive.heading)
      this.mirrorTime = 0
    }
    r.autoClear = false
    r.clearDepth()
    r.render(this.scene, this.eye)
    r.autoClear = true
  }
}

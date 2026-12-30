import { clamp } from './route.ts'

export type Pose = { x: number; y: number; s: number; yaw: number; pitch: number }
export type Bookmark = Pose & { seed: number; fov: number }
export const limits = {
  speed: [0.5, 170],
  boost: [1, 30],
  sensitivityX: [5, 300],
  sensitivityY: [5, 300],
  smoothing: [0, 600],
  fov: [25, 110],
} as const
export function cameraDefaults() {
  return {
    speed: 17,
    boost: 30,
    sensitivityX: 100,
    sensitivityY: 100,
    smoothing: 0,
    fov: 64,
    invert: false,
    level: false,
    hideHUD: false,
  }
}
export type CameraSettings = ReturnType<typeof cameraDefaults>
export function cameraSettings(saved?: Partial<CameraSettings>) {
  const settings = cameraDefaults()
  if (!saved) return settings
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const n = saved[key]
    if (typeof n === 'number' && Number.isFinite(n)) settings[key] = clamp(n, ...limits[key])
  }
  for (const key of ['invert', 'level', 'hideHUD'] as const) settings[key] = saved[key] === true
  return settings
}

export class Flight {
  private dx = 0
  private dy = 0
  private orbit = 0
  stop() {
    this.dx = this.dy = this.orbit = 0
  }
  look(x: number, y: number, cfg: CameraSettings) {
    this.dx -= x * 0.00004 * cfg.sensitivityX
    this.dy += y * 0.00004 * cfg.sensitivityY * (cfg.invert ? 1 : -1)
    this.orbit = 0
  }
  circle(radius: number) {
    this.stop()
    this.orbit = radius
  }
  move(f: Pose, keys: Set<string>, dt: number, cfg: CameraSettings) {
    const alpha = cfg.smoothing ? 1 - Math.exp((-1000 * dt) / cfg.smoothing) : 1
    f.yaw += alpha * this.dx
    f.pitch = clamp(f.pitch + alpha * this.dy, -1.55, 1.55)
    this.dx *= 1 - alpha
    this.dy *= 1 - alpha
    const boost = keys.has('ShiftLeft') || keys.has('ShiftRight') ? cfg.boost : 1
    const speed = dt * Math.min(510, cfg.speed * boost)
    const axis = (a: string, b: string) => Number(keys.has('Key' + a)) - Number(keys.has('Key' + b))
    const forward = axis('W', 'S'),
      side = axis('D', 'A'),
      up = axis('E', 'Q')
    if (forward || side || up) this.orbit = 0
    if (this.orbit) {
      const yaw = f.yaw + dt * 0.24
      f.x += this.orbit * (Math.sin(yaw) - Math.sin(f.yaw))
      f.s += this.orbit * (Math.cos(f.yaw) - Math.cos(yaw))
      f.yaw = yaw
      return
    }
    const pitch = cfg.level ? 0 : f.pitch
    const flat = forward * Math.cos(pitch),
      vertical = up + forward * Math.sin(pitch)
    const step = speed / Math.max(1, Math.hypot(flat, side, vertical))
    f.x += step * (side * Math.cos(f.yaw) - flat * Math.sin(f.yaw))
    f.s += step * (flat * Math.cos(f.yaw) + side * Math.sin(f.yaw))
    f.y += step * vertical
  }
}

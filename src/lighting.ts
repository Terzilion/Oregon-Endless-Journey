import { Vector3 } from 'three'
import { uni } from './materials'
import { clamp, smooth } from './route'
import type { Drive } from './drive'
let flash = 0,
  timer = 9
let triggered = false
export function lightning(enabled = true) {
  triggered = enabled
  if (!enabled) flash = 0
}
export function lighting(car: Drive, origin: number, dt: number, fog = true, station = car.p.s) {
  const p = car.p,
    f = car.route.near(station)
  const elevation = Math.cos(((p.time - 12.65) * Math.PI) / 12)
  const sun = smooth((elevation + 0.19) * 2.1)
  const sunset = Math.exp(-((elevation - 0.011) ** 2) * 36) * (1 - p.cloud * 0.66)
  let thunder = false
  if (triggered || (p.forecast === 6 && p.rain > 0.7 && (timer -= dt) <= 0)) {
    triggered = false
    timer = 9 + Math.random() * 21
    flash = 0.41
    thunder = true
  } else flash = Math.max(0, flash - dt * 2.7)
  const day = clamp(0.065 + sun * (1.025 - p.cloud * 0.21) + flash)
  uni.rain.value = p.rain
  uni.sunlight.value
    .set(Math.sin(((p.time - 12.65) * Math.PI) / 12), 0.56 + Math.max(0, elevation), -0.56)
    .normalize()
  uni.cloud.value = p.cloud
  uni.daylight.value = day
  uni.clock.value += dt
  const region = car.route.land(station)
  uni.haze.value = fog
    ? p.fog * (0.68 + 0.27 * region.moisture - 0.19 * region.open + 0.12 * region.gorge)
    : 0
  uni.mist.value
    .set(0.069, 0.098, 0.15)
    .lerp(new Vector3(0.87, 0.91, 0.935), day)
    .addScaledVector(new Vector3(0.44, 0.108, -0.095), sunset)
  uni.sky.value
    .set(0.015, 0.023, 0.042)
    .lerp(new Vector3(0.21, 0.5, 0.75).lerp(new Vector3(0.57, 0.64, 0.7), p.cloud), day)
  uni.wet.value = p.wet
  uni.lightOn.value = p.lights ? 1 : 0
  uni.pond.value = p.passed === f.id ? Math.min(0.52, p.pool) : p.pool
  uni.wash.value = f.kind === 'ford' ? origin - f.d : 9999
  return { day, thunder }
}

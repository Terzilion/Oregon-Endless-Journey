import { forecourts } from './forecourts.ts'
import { Route, LANE, clamp, mix, smooth, mod, hash, type Stop } from './route.ts'
export const weatherNames = [
  'Overcast',
  'Light rain',
  'Heavy rain',
  'Dense fog',
  'Partly cloudy',
  'Clear',
  'Thunderstorm',
]
const weather = [
  [0.94, 0, 0.0063],
  [0.89, 0.38, 0.0085],
  [0.98, 0.83, 0.012],
  [0.94, 0.04, 0.031],
  [0.49, 0, 0.004],
  [0.06, 0, 0.003],
  [1, 1, 0.014],
]
export function newTrip(seed = 1970, time = 17.25, forecast = 1) {
  const [cloud, rain, fog] = weather[forecast]
  return {
    seed,
    time,
    forecast,
    cloud,
    rain,
    fog,
    s: 0,
    u: LANE,
    v: 0,
    auto: true,
    cruise: 47,
    yaw: null as number | null,
    turn: null as number | null,
    passed: null as number | null,
    parked: false,
    cup: '',
    fuel: 78,
    wet: rain > 0.1 ? 0.89 : 0.14,
    pool: 0,
    weatherTimer: 154,
    cycle: 0,
    lights: true,
    wipers: true,
    distance: 0,
    served: null as number | null,
  }
}
export type Trip = ReturnType<typeof newTrip>
export function clockText(t: number) {
  const min = Math.floor(t * 60)
  return (
    (Math.floor(min / 60) % 12 || 12) + ':' + String(min % 60).padStart(2, '0') + (min < 720 ? ' AM' : ' PM')
  )
}
export function approach(a: number, b: number, k: number, dt: number) {
  return mix(a, b, 1 - Math.exp(-dt * k))
}
export const labels = { coffee: 'Drive-thru', fuel: 'Fuel stop', rest: 'Lake overlook', ford: 'Creek bypass' }
export function forecastStep(p: Trip, dt: number, dynamic: boolean, rate: number) {
  p.time = mod(p.time + (dt * rate) / 3600, 24)
  if (dynamic && (p.weatherTimer -= dt) <= 0) {
    p.weatherTimer = 92 + hash(p.seed + p.cycle * 821) * 162
    p.forecast = mod(p.forecast + 1 + Math.floor(hash(p.seed + ++p.cycle * 11) * 6), 7)
  }
  const [c, r, h] = weather[p.forecast]
  p.cloud = approach(p.cloud, c, 0.18, dt)
  p.rain = approach(p.rain, r, 0.23, dt)
  p.fog = approach(p.fog, h, 0.21, dt)
  p.wet = clamp(p.wet + dt * (p.rain * 0.052 - (1 - p.rain) * (0.004 + 0.008 * (1 - p.cloud))))
  p.pool = clamp(
    p.pool + dt * (Math.max(0, p.rain - 0.48) * 0.061 * p.wet - Math.max(0, 0.63 - p.rain) * 0.024)
  )
}
export class Drive {
  route: Route
  p: Trip
  keys = new Set<string>()
  steer = 0
  bank = 0
  private reverse = false
  blocked?: (x: number, s: number) => boolean
  get heading() {
    return this.p.yaw!
  }
  service: Stop | null = null
  constructor(p: Trip) {
    this.p = p
    this.route = new Route(p.seed)
    // Old saves had a lane offset but no absolute orientation.
    p.yaw ??= Math.atan(this.route.slope(p.s))
    if (!p.auto) this.manual()
  }
  get next() {
    return this.route.next(this.p.s)
  }
  get turning() {
    return this.p.turn == null ? null : this.route.stop(this.p.turn)
  }
  get closed() {
    return this.p.pool > 0.72 && this.p.passed !== this.route.near(this.p.s).id
  }
  get canTurn() {
    const f = this.next,
      d = f.d - this.p.s
    return this.p.auto && !this.p.parked && !this.turning && d < 186 && d > (f.kind === 'ford' ? 139 : 68)
  }
  get nav() {
    const p = this.p,
      f = this.turning ?? this.next,
      d = Math.round(f.d - p.s)
    if (p.parked) return 'PARKED   /   P • LEAVE'
    if (f.kind === 'ford' && this.closed && d < 325 && d > 0)
      return 'CLOSED  /  ' + (f.side > 0 ? 'RIGHT' : 'LEFT') + ' BYPASS'
    if (this.turning)
      return f.kind === 'ford'
        ? 'DETOUR'
        : p.served === f.id
          ? 'REJOINING HIGHWAY'
          : 'ENTERING  /  ' + labels[f.kind]
    return (this.canTurn ? 'E  /  ' : '') + labels[f.kind] + '   ' + Math.max(0, d) + ' m'
  }
  // Convert the world position back to metres in the rotated service lot.
  // Its origin is the centre of the pull-through lane (see stops.ts).
  private lot(s: number, u: number, f: Stop) {
    const dx = this.route.x(s) + u - this.route.x(f.d) - 9.6
    const dz = f.d - s
    const slope = this.route.slope(f.d)
    const scale = 1 / Math.hypot(1, slope)
    return { x: 9.6 + (dx + slope * dz) * scale, z: (dz - slope * dx) * scale }
  }
  get atService() {
    const { p } = this
    const f = this.route.near(p.s)
    if (f.kind === 'ford' || Math.abs(f.d - p.s) > 36) return null
    const { x, z } = this.lot(p.s, p.u, f)
    if (f.kind === 'fuel')
      return forecourts[f.brand].pumps.some(([px, pz]) =>
        Math.abs(x - px) < 4.25 && Math.abs(z - pz) < 3.65) ? f : null
    if (f.kind === 'coffee')
      return Math.abs(x - 10.1) < 2.45 && Math.abs(z) < 3.3 ? f : null
    return x > 7 && x < 23 && Math.abs(z) < 11 ? f : null
  }
  interact() {
    const { p } = this
    const site = this.atService
    if (site && Math.abs(p.v) < 0.6) {
      this.service = site
      p.v = 0
      p.parked = true
    } else if (this.canTurn) {
      p.turn = this.next.id
      p.parked = false
    } else if (p.auto && this.turning) {
      const f = this.turning
      if (f.d - p.s > (f.kind === 'ford' ? 139 : 69) && !(f.kind === 'ford' && this.closed))
        p.turn = null
    }
  }
  depart() {
    const p = this.p
    p.parked = false
    if (this.service) p.served = p.turn
    this.service = null
  }
  private manual() {
    const p = this.p
    p.auto = false
    p.served = p.turn = null
  }
  private enableAuto() {
    const { p, route } = this
    const f = route.near(p.s)
    const branch = route.branch(p.s, f)
    const onBranch = branch > 3 && Math.abs(p.u - branch * f.side) < Math.abs(p.u - LANE)
    p.turn = onBranch ? f.id : null
    p.served = onBranch && f.kind !== 'ford' && f.d - p.s < 6 ? f.id : null
    p.auto = true
    p.parked = false
  }
  input(key: string) {
    const p = this.p
    if (key === 'KeyE') this.interact()
    // A quick tap can be released between rendered frames.
    if (p.auto && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'].includes(key))
      this.manual()
    if (key === 'KeyP') {
      if (p.parked && p.turn !== null && this.atService?.id === p.turn) p.served = p.turn
      p.parked = !p.parked
    }
    if (key === 'KeyC') {
      if (p.auto && !p.parked) this.manual()
      else this.enableAuto()
    }
    if (key === 'Backspace') {
      this.manual()
      p.v = this.steer = this.bank = 0
      p.u = LANE
      p.yaw = Math.atan(this.route.slope(p.s))
      p.parked = false
      this.keys.clear()
    }
    // Braking all the way to a stop must not engage reverse until the next press.
    if (key === 'KeyS' || key === 'ArrowDown') this.reverse = p.v <= 0
    if (key === 'KeyH') p.lights = !p.lights
    if (key === 'KeyV') p.wipers = !p.wipers
    if (key === 'Equal' || key === 'Minus') p.cruise = clamp(p.cruise + (key === 'Equal' ? 4 : -4), 15, 68)
    this.keys.add(key)
  }
  update(dt: number) {
    const { p, keys } = this
    const down = (a: string, b: string) => keys.has(a) || keys.has(b)
    const gas = down('KeyW', 'ArrowUp'),
      brake = down('KeyS', 'ArrowDown'),
      hard = keys.has('Space')
    const axis = +down('KeyD', 'ArrowRight') - +down('KeyA', 'ArrowLeft')
    if (gas || brake || hard || axis) {
      if (p.auto) this.manual()
      if (gas || (brake && this.reverse)) p.parked = false
    }
    if (p.auto && !p.parked) {
      this.autopilot(dt)
      return
    }
    const steps = Math.ceil(dt * 60)
    for (let i = 0; i < steps; i++)
      this.move(dt / steps, axis, gas, brake, hard || p.parked)
  }
  private move(dt: number, axis: number, gas: boolean, brake: boolean, hard: boolean) {
    const { p, route } = this
    const speed = Math.abs(p.v)
    const drag = 0.62 + speed * speed * 0.0014
    if (hard || (gas && brake) || (brake && !this.reverse) || (gas && p.v < 0)) {
      p.v = Math.sign(p.v) * Math.max(0, speed - (hard ? 11 : 8 - p.wet * 1.6) * dt)
    } else if (gas) p.v = Math.min(33, p.v + (4.7 - drag) * dt)
    else if (brake) p.v = Math.max(-7, p.v - (3 - drag) * dt)
    else p.v = Math.sign(p.v) * Math.max(0, speed - drag * dt)

    // World yaw, in radians from -Z. Steering changes curvature, never the
    // distance to a lane. The turn radius grows with speed and wet pavement.
    this.steer = approach(this.steer, axis, axis ? 5.6 : 12, dt)
    const curvature = axis ? this.steer / (5.6 + p.v * p.v / (7.2 - p.wet * 1.6)) : 0
    const travel = p.v * dt
    const turn = curvature * travel
    const mid = this.heading + turn / 2
    this.bank = approach(this.bank, -curvature * p.v * p.v * 0.006, 5, dt)
    if (!travel) return
    const s = p.s + travel * Math.cos(mid)
    const x = route.x(p.s) + p.u + travel * Math.sin(mid)
    const u = x - route.x(s)
    if (this.obstructed(s, u, x)) {
      p.v = 0
      return
    }
    if (turn) p.yaw = Math.atan2(Math.sin(this.heading + turn), Math.cos(this.heading + turn))
    p.s = s
    p.u = u
    this.mileage(Math.abs(travel))
  }
  private obstructed(s: number, u: number, x: number) {
    const f = this.route.near(s)
    const delta = f.d - s
    if (f.kind === 'ford' && this.closed && Math.abs(delta - 28) < 1.35 && Math.abs(u) < 4.8)
      return true
    if (Math.abs(u) < 3.7) return false
    const crossing = this.route.crossing(s, f)
    if (crossing && Math.abs(s - crossing.center) <= crossing.half) {
      if (Math.abs(u) >= 3.84 && Math.abs(u) < 5.54) return true
      if (Math.abs(u) > 5.54 && Math.abs(s - crossing.center) < crossing.half * 0.62) return true
    }
    if (this.route.basin(s, u, f) > 0.05 || this.blocked?.(x, s)) return true
    if (Math.abs(u + 4.77 * f.side) < 0.89 && this.route.hasRail(s)) return true
    if (f.kind === 'ford' || Math.abs(delta) > 55) return false
    const local = this.lot(s, u, f)
    const z = Math.abs(local.z)
    if (f.kind === 'fuel') {
      if (local.x > 28.15 && local.x < 40.55 && Math.abs(local.z + 1) < 13.2) return true
      return forecourts[f.brand].pumps.some(([px, pz]) =>
        Math.abs(local.x - px) < 1.59 && Math.abs(local.z - pz + 0.55) < 2.77)
    } else if (f.kind === 'coffee' && local.x > 11.38 && local.x < 20.6 && z < 5.1) return true
    return false
  }
  private mileage(metres: number) {
    this.p.distance += metres
    this.p.fuel = Math.max(0, this.p.fuel - metres * 0.00047)
  }
  private autopilot(dt: number) {
    const { p, route: r } = this
    const near = r.near(p.s),
      delta = near.d - p.s
    // Commit at the fork. A late weather change must not strand a car past the exit.
    if (near.kind === 'ford' && delta < 201 && delta > 0 && p.turn !== near.id) {
      if (delta > 139 && this.closed) p.turn = near.id
      else if (delta <= 139) p.passed = near.id
    }
    let f = this.turning
    if (f && p.s - f.d > (f.kind === 'ford' ? 143 : 70)) {
      p.turn = null
      p.served = null
      f = null
    }
    const remaining = f ? f.d - p.s : Infinity
    const stop = f && f.kind !== 'ford' && p.served !== f.id && remaining >= -0.15
    const curve = (r.slope(p.s + 24) - r.slope(p.s)) / 24
    let target = Math.min(p.cruise * 0.44704, Math.sqrt(2.85 / (Math.abs(curve) + 0.0001)))
    if (f) target = Math.min(target, f.kind === 'ford' ? 12 : Math.max(6, remaining * 0.175))
    let acc = clamp((target - p.v) * 1.3, -4.9, 3.8)
    if (stop) {
      const safe = Math.sqrt(2 * 4.4 * Math.max(0, remaining))
      if (p.v > safe || remaining < 60)
        acc = clamp((Math.min(safe, Math.max(2.4, remaining * 0.28)) - p.v) * 3, -8, 2.4)
    }
    p.v = clamp(p.v + acc * dt, 0, 33)
    const prior = p.s
    p.s += (p.v * dt) / Math.hypot(1, r.slope(p.s))
    if (stop && remaining <= p.s - prior + 0.13) {
      p.s = f!.d
      p.v = 0
      p.parked = true
      this.service = f!
    }
    const path = (s: number) => {
      if (!f) return LANE
      const k = r.branch(s, f),
        frac = smooth(k / (f.kind === 'ford' ? 16 : 9.6))
      return mix(LANE, 0, frac) + k * f.side
    }
    const startOffset = p.u - path(prior)
    const correction = clamp(startOffset * (1 - Math.exp(-p.v * 0.143 * dt)), -p.v * dt * 0.47, p.v * dt * 0.47)
    const offset = startOffset - correction
    const previousX = r.x(prior) + p.u
    p.u = path(p.s) + (Math.abs(offset) < 0.00001 ? 0 : offset)
    this.mileage(Math.hypot(p.s - prior, r.x(p.s) + p.u - previousX))
    const bend = path(p.s + 1) - path(p.s)
    const targetYaw = Math.atan(r.slope(p.s + 4) + bend - clamp(offset * 0.143, -0.47, 0.47))
    const deltaYaw = targetYaw - this.heading
    p.yaw = this.heading + Math.atan2(Math.sin(deltaYaw), Math.cos(deltaYaw)) * (1 - Math.exp(-7 * dt))
    this.steer = approach(this.steer, clamp(deltaYaw * 2.6, -1, 1), 6, dt)
    this.bank = approach(
      this.bank,
      clamp(-curve * p.v * p.v * 0.005 - this.steer * 0.022, -0.043, 0.043),
      3,
      dt
    )
  }
}

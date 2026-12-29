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
    offset: 0,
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
  heading = 0
  bank = 0
  service: Stop | null = null
  constructor(p: Trip) {
    this.p = p
    this.route = new Route(p.seed)
    this.heading = this.route.slope(p.s)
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
    return !this.turning && d < 186 && d > (f.kind === 'ford' ? 139 : 68)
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
  interact() {
    const { p } = this,
      f = this.next
    if (this.canTurn) {
      p.turn = f.id
      p.parked = false
      p.auto = true
    } else if (p.parked) {
      if (this.turning && this.turning.kind !== 'ford' && Math.abs(this.turning.d - p.s) < 6)
        this.service = this.turning
      else this.depart()
    } else if (
      this.turning &&
      this.turning.d - p.s > (f.kind === 'ford' ? 139 : 69) &&
      !(f.kind === 'ford' && this.closed)
    )
      p.turn = null
  }
  depart() {
    const p = this.p
    p.parked = false
    p.served = p.turn
    p.auto = true
    this.service = null
  }
  input(key: string) {
    const p = this.p
    if (key === 'KeyE') this.interact()
    if (key === 'KeyP') {
      if (p.parked) this.depart()
      else {
        p.parked = true
        p.auto = false
      }
    }
    if (key === 'KeyC') {
      if (p.parked) this.depart()
      else p.auto = !p.auto
    }
    if (key === 'KeyH') p.lights = !p.lights
    if (key === 'KeyV') p.wipers = !p.wipers
    if (key === 'Equal' || key === 'Minus') p.cruise = clamp(p.cruise + (key === 'Equal' ? 4 : -4), 15, 68)
    this.keys.add(key)
  }
  update(dt: number) {
    const { p, route: r, keys } = this
    const down = (a: string, b: string) => keys.has(a) || keys.has(b)
    const gas = down('KeyW', 'ArrowUp'),
      brake = down('KeyS', 'ArrowDown') || keys.has('Space')
    const axis = +down('KeyD', 'ArrowRight') - +down('KeyA', 'ArrowLeft')
    if (gas || brake || axis) {
      p.auto = false
      if (gas) p.parked = false
    }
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
    const drag = 0.3 + p.v * p.v * 0.0012
    let acc = p.auto ? clamp((target - p.v) * 1.3, -4.9, 3.8) : gas ? 4.7 - drag : -drag
    if (stop) {
      const safe = Math.sqrt(2 * 4.4 * Math.max(0, remaining))
      if (p.v > safe || remaining < 60)
        acc = clamp((Math.min(safe, Math.max(2.4, remaining * 0.28)) - p.v) * 3, -8, 2.4)
    }
    if (brake || p.parked) acc = keys.has('Space') || p.parked ? -11 : -8 + p.wet * 1.6
    p.v = clamp(p.v + acc * dt, 0, 33)
    const prior = p.s
    p.s += (p.v * dt) / Math.hypot(1, this.heading)
    if (stop && remaining <= p.s - prior + 0.13) {
      p.s = f!.d
      p.v = 0
      p.parked = true
      this.service = f!
    }
    p.distance += Math.max(0, p.s - prior) * Math.hypot(1, this.heading)
    p.fuel = clamp(p.fuel - p.v * dt * 0.00047, 0, 100)
    const steerSpeed = p.v * (0.21 - 0.035 * p.wet)
    this.steer = approach(this.steer, axis, 5.6, dt)
    p.offset = clamp(p.offset + this.steer * steerSpeed * dt, -5.17, 1.56)
    if (p.auto || f) p.offset = approach(p.offset, 0, p.v * 0.143, dt)
    if (f) p.offset = clamp(p.offset, -1.05, 1.05)
    const path = (s: number) => {
      if (!f) return LANE
      const k = r.branch(s, f),
        frac = smooth(k / (f.kind === 'ford' ? 16 : 9.6))
      return mix(LANE, 0, frac) + k * f.side
    }
    const bend = path(p.s + 1) - path(p.s)
    p.u = path(p.s) + p.offset
    this.heading = approach(this.heading, r.slope(p.s + 4) + bend + this.steer * 0.11, 7, dt)
    this.bank = approach(
      this.bank,
      clamp(-curve * p.v * p.v * 0.005 - this.steer * 0.022, -0.043, 0.043),
      3,
      dt
    )
  }
}

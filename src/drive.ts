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
    auto: false,
    rpm: 780,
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
  wheelAngle = 0
  heading = 0
  bank = 0
  pitch = 0
  heave = 0
  gear = 1
  acceleration = 0
  braking = false
  private lateral = 0
  private rollRate = 0
  private pitchRate = 0
  private bounce = 0
  private pendingTime = 0
  private static readonly step = 1 / 120
  service: Stop | null = null
  constructor(p: Trip) {
    p.rpm ??= 780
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
    this.service = null
  }
  input(key: string) {
    const p = this.p
    if (key === 'KeyE') this.interact()
    if (key === 'KeyP') {
      this.keys.clear()
      if (p.parked) this.depart()
      else {
        p.parked = true
        p.auto = false
      }
    }
    if (key === 'KeyC') {
      this.keys.clear()
      if (p.parked) this.depart()
      p.auto = !p.auto
    }
    if (
      ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
        key
      )
    ) {
      p.auto = false
      this.keys.add(key)
    }
    if (key === 'KeyH') p.lights = !p.lights
    if (key === 'KeyV') p.wipers = !p.wipers
    if (key === 'Equal' || key === 'Minus') p.cruise = clamp(p.cruise + (key === 'Equal' ? 4 : -4), 15, 68)
  }
  update(dt: number, weather?: { dynamic: boolean; rate: number }) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const h = Drive.step
    this.pendingTime += dt
    while (this.pendingTime + 1e-10 >= h) {
      this.pendingTime -= h
      if (weather) forecastStep(this.p, h, weather.dynamic, weather.rate)
      this.integrate(h)
      if (this.service) {
        this.pendingTime = 0
        break
      }
    }
  }
  private integrate(dt: number) {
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
    const path = (s: number) => {
      if (!f) return LANE
      const k = r.branch(s, f)
      return mix(LANE, 0, smooth(k / (f.kind === 'ford' ? 16 : 9.6))) + k * f.side
    }
    const tangent = (s: number) => r.slope(s) + path(s + 0.5) - path(s - 0.5)
    const slope = tangent(p.s),
      stretch = Math.hypot(1, slope)
    const curve = (Math.atan(tangent(p.s + 5)) - Math.atan(tangent(p.s - 5))) / (10 * stretch)
    const elevation = (s: number) => r.height(s, path(s) + p.offset)
    const grade = (elevation(p.s + 2) - elevation(p.s - 2)) / (4 * stretch)
    const grip = 9.81 * (0.98 - 0.29 * p.wet - 0.13 * p.pool)
    let target = p.cruise * 0.44704
    if (p.auto) {
      // Look beyond the current bend and reserve braking distance for
      // tightening curves, including the return from a detour.
      for (const metres of [0, 12, 25, 42, 60]) {
        const at = p.s + metres / stretch
        const k =
          Math.abs(Math.atan(tangent(at + 5)) - Math.atan(tangent(at - 5))) /
          (10 * Math.hypot(1, tangent(at)))
        target = Math.min(target, Math.sqrt(2.65 / (k + 0.0001) + 2 * 2.35 * metres))
      }
    }
    if (f) target = Math.min(target, f.kind === 'ford' ? 12 : Math.max(6, remaining * 0.175))
    // Effective mass 1570 kg. Rolling resistance, aerodynamic drag,
    // power-limited tractive force and grade all act along the tangent.
    const drag = (224 + 0.46 * p.v * p.v) / 1570 + 9.81 * grade
    const motor = Math.min(4.5, 86 / Math.max(1, p.v))
    let demand = p.auto ? clamp((target - p.v) * 1.25, -4.9, motor - drag) : gas ? motor - drag : -drag - 0.19
    if (!gas && !p.auto && p.v < 0.1) demand = Math.min(0, demand)
    // The approach limiter may slow a manual driver, never open the throttle.
    if (stop) {
      const safe = Math.sqrt(2 * 3.5 * Math.max(0, remaining))
      const limit = Math.min(safe, Math.max(2.3, remaining * 0.28))
      demand = Math.min(demand, (limit - p.v) * 3)
    }
    if (brake || p.parked) demand = keys.has('Space') || p.parked ? -10.8 : -7.6
    const roadLoad = curve * p.v * p.v
    const sensitivity = 1 / (1 + (p.v / 11) ** 2)
    this.steer = approach(this.steer, axis * (0.08 + 0.92 * sensitivity), axis ? 5.8 : 8.5, dt)
    const guided = p.auto || !!f
    const wheelbase = 2.76
    const wheelDemand = guided && !axis ? Math.atan(wheelbase * curve) : this.steer * 0.34
    this.wheelAngle = approach(this.wheelAngle, wheelDemand, 16, dt)
    const wheelLoad = (p.v * p.v * Math.tan(this.wheelAngle)) / wheelbase
    const lateralLoad = clamp(guided ? roadLoad : wheelLoad, -grip * 0.83, grip * 0.83)
    const available = Math.sqrt(grip * grip - lateralLoad * lateralLoad)
    this.acceleration = approach(
      this.acceleration,
      clamp(demand, -available, available),
      brake || p.parked ? 16 : 6,
      dt
    )
    this.braking = brake || p.parked || this.acceleration < -1.1
    const oldSpeed = p.v
    p.v = clamp(p.v + this.acceleration * dt, 0, 38)
    if (!p.v && this.acceleration < 0) this.acceleration = 0
    const prior = p.s
    p.s += ((p.v + oldSpeed) * 0.5 * dt) / Math.hypot(1, this.heading)
    if (stop && remaining <= p.s - prior + 0.13) {
      p.s = f!.d
      p.v = this.acceleration = 0
      p.parked = true
      this.service = f!
    }
    p.distance += Math.max(0, p.s - prior) * Math.hypot(1, this.heading)
    p.fuel = clamp(p.fuel - p.v * dt * 0.00047, 0, 100)
    const ratios = [3.63, 2.18, 1.42, 1, 0.76]
    const shaft = (p.v * 3.73 * 60) / (2 * Math.PI * 0.333)
    if (this.gear < 5 && shaft * ratios[this.gear - 1] > (gas ? 4430 : 3260)) this.gear++
    else if (this.gear > 1 && shaft * ratios[this.gear - 1] < 1540) this.gear--
    p.rpm = approach(
      p.rpm,
      Math.max(780 + Math.max(0, this.acceleration) * 144, shaft * ratios[this.gear - 1]),
      10,
      dt
    )

    // A bicycle model in the road frame. A straight steering wheel now
    // carries the car towards the outside of a curve. Only cruise and a
    // selected slip road request lane-centering forces.
    const follow = guided && !axis
    const correction = guided
      ? follow
        ? -clamp(p.offset * 2.35, -2.8, 2.8)
        : p.v * Math.tan(this.steer * 0.3)
      : 0
    const force = guided ? roadLoad + (correction - this.lateral) * 7 : wheelLoad - this.lateral * 1.65
    const lateralGrip = Math.sqrt(Math.max(0, grip ** 2 - this.acceleration ** 2))
    const cornering = clamp(force, -lateralGrip, lateralGrip)
    const latAcc = cornering - (guided ? clamp(roadLoad, -lateralGrip, lateralGrip) : roadLoad)
    this.lateral = clamp(this.lateral + latAcc * dt, -p.v * 0.36, p.v * 0.36)
    const branchBlend = f ? smooth(r.branch(p.s, f) / 5) : 0
    const next = p.offset + this.lateral * dt * stretch
    p.offset = clamp(next, mix(-5.17, -1.05, branchBlend), mix(1.38, 1.05, branchBlend))
    if (next !== p.offset) {
      // Dissipate outward speed on the shoulder without bouncing across lanes.
      p.v = Math.max(0, p.v - Math.abs(this.lateral) * 0.12)
      this.lateral = 0
    }
    if (follow && Math.abs(p.offset) < 0.00001 && Math.abs(this.lateral) < 0.0001) p.offset = this.lateral = 0
    p.u = path(p.s) + p.offset
    const yaw = Math.atan(slope) + Math.atan2(this.lateral, Math.max(1, p.v))
    this.heading = approach(this.heading, Math.tan(yaw), 10, dt)

    // Sprung body: critically damped pitch, slightly underdamped roll/heave.
    const roll = clamp(-cornering * 0.008, -0.064, 0.064)
    this.rollRate += (66 * (roll - this.bank) - 11 * this.rollRate) * dt
    this.bank += this.rollRate * dt
    this.pitchRate += (97 * (this.acceleration * 0.0046 - this.pitch) - 18 * this.pitchRate) * dt
    this.pitch += this.pitchRate * dt
    const bump = (Math.sin(p.s * 1.82) + 0.45 * Math.sin(p.s * 4.38 + r.a)) * 0.005
    this.bounce += (155 * (bump - this.heave) - 15 * this.bounce) * dt
    this.heave += this.bounce * dt
  }
}

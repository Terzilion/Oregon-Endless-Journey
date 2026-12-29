import type { Trip } from './drive'
import { random } from './route'

type G = CanvasRenderingContext2D
type Run = { x: number; y: number; r: number; speed: number; life: number; seed: number }
const tau = Math.PI * 2
const wipers = [
  { x: 654, reach: 2.08 },
  { x: 1264, reach: 1.795 },
]
const base = 662,
  parked = 0.107,
  tip = 596,
  heel = 90

export function layer(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}

function waterFilm() {
  const g = layer(1280, 538)
  g.scale(0.8, 0.8)
  return g
}

// Pre-bake menisci and the inverted sky/treeline visible at the foot of a bead.
function beads() {
  const g = layer(48 * 6, 48)
  const rand = random(714)
  for (let i = 0; i < 6; i++) {
    g.save()
    g.translate(24 + i * 48, 24)
    g.rotate((rand() - 0.5) * 0.47)
    g.scale(0.87 + rand() * 0.1, 1)
    g.beginPath()
    g.moveTo(0, -21)
    g.bezierCurveTo(14, -21, 21, -6, 21, 5)
    g.bezierCurveTo(21, 24, -18, 30, -21, 6)
    g.bezierCurveTo(-22, -9, -11, -21, 0, -21)
    const body = g.createRadialGradient(0, 7, 1, 0, 2, 24)
    body.addColorStop(0, '#14212943')
    body.addColorStop(0.6, '#030c1491')
    body.addColorStop(0.82, '#080d10c4')
    body.addColorStop(1, '#e8fdff96')
    g.fillStyle = body
    g.fill()
    g.clip()
    g.beginPath()
    g.moveTo(-20, 10)
    for (let x = -17; x <= 17; x += 2)
      g.lineTo(x, 2 + rand() * 6 + x * x * 0.018 + Math.sin(x * 0.12 + i) * 3)
    g.quadraticCurveTo(0, 28, -20, 10)
    const sky = g.createLinearGradient(0, 0, 0, 18)
    sky.addColorStop(0, '#cedbee44')
    sky.addColorStop(0.65, '#d6effabf')
    sky.addColorStop(1, '#efffff21')
    g.fillStyle = sky
    g.fill()
    g.strokeStyle = '#e3f8ff93'
    g.lineWidth = 2
    g.beginPath()
    g.arc(0, 0, 17.5, 3.65, 4.65 + rand() * 1.15)
    g.stroke()
    g.fillStyle = '#faffffda'
    g.beginPath()
    g.ellipse(-7, -13, 4.2, 2.4, -0.5, 0, tau)
    g.fill()
    g.restore()
  }
  return g.canvas
}

function blade() {
  const g = layer(612, 50)
  g.translate(604, 30)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  const rail = (d: string, c: string, w: number) => {
    g.strokeStyle = c
    g.lineWidth = w
    g.stroke(new Path2D(d))
  }
  rail('M-596 0 Q-336 -3 -90 0', '#060a0c', 5)
  rail('M-596 -2 Q-336 -5 -90 -2', '#485459', 1)
  // Spring yokes make four points of contact with the flexible rubber.
  rail('M-564 -2 Q-460 -18 -376 -4 M-324 -4 Q-218 -19 -126 -2', '#080a0b', 5)
  rail('M-548 -6 Q-461 -18 -390 -7 M-305 -8 Q-225 -19 -137 -5', '#41494b', 1.5)
  rail('M-478 -10 Q-337 -23 -213 -11', '#060809', 6)
  rail('M-464 -13 Q-337 -25 -221 -14', '#3c4445', 1.5)
  rail('M-353 -14 L-97 8 -28 6 0 0', '#07090a', 9)
  rail('M-338 -17 L-97 5 -33 3', '#34393a', 2)
  rail('M-359 -15 L-322 -15', '#141719', 13)
  rail('M-360 -21 L-326 -21', '#495253', 1.8)
  rail('M-350 -15 L-349 -15', '#585c5c', 4)
  return g.canvas
}

export class Windshield {
  private film = waterFilm()
  private residue = waterFilm()
  private atlas = beads()
  private arm = blade()
  private streams: Run[] = []
  private idle: Run[] = []
  private rain = new Float32Array(400 * 3)
  private timer = 0
  private elapsed = 0
  private dryTime = 0
  private pause = 0
  private travel = 0
  phase = 0
  get dry() {
    return this.dryTime >= 6 && this.phase === 0
  }
  constructor() {
    const rand = random(4316)
    for (let i = 0; i < this.rain.length; i++) this.rain[i] = rand()
  }
  reset(rain: number) {
    this.film.clearRect(0, 0, 1600, 673)
    this.residue.clearRect(0, 0, 1600, 673)
    this.idle.push(...this.streams)
    this.streams.length = 0
    this.dryTime = rain > 0.001 ? 0 : 6
    this.travel = this.pause = this.phase = this.timer = this.elapsed = 0
    if (this.dryTime === 0) this.spray(Math.round(rain * 5300))
  }
  private bead(g: G, x: number, y: number, r: number, index: number, stretch = 1) {
    g.drawImage(this.atlas, index * 48, 0, 48, 48, x - r, y - r * stretch, r * 2, r * 2 * stretch)
  }
  private spray(count: number) {
    for (let i = 0; i < count; i++) {
      const x = Math.random() * 1600,
        y = Math.random() * 662
      const t = Math.random()
      if (t > 0.977 && this.streams.length < 230) {
        const d = this.idle.pop() ?? ({} as Run)
        d.x = x
        d.y = y
        d.r = 3.5 + 3.8 * Math.random()
        d.speed = 0
        d.life = 1 + Math.random() * 3
        d.seed = Math.random() * tau
        this.streams.push(d)
      } else {
        const r = 0.74 + t ** 4 * 3.85
        this.bead(this.film, x, y, r, i % 6, 0.85 + Math.random() * 0.48)
      }
    }
  }
  private sweep(dt: number, p: Trip) {
    const previousPhase = this.phase
    if (this.phase > 0 || (p.wipers && p.rain > 0.03 && this.pause <= 0)) {
      this.phase += dt * (3.15 + p.rain * 2.45)
      if (this.phase >= tau) {
        this.phase = 0
        this.pause = Math.max(0.11, 3.2 - 4.9 * p.rain)
      }
    } else this.pause -= dt
    const old = this.travel
    this.travel = (1 - Math.cos(this.phase)) * 0.5
    if (old === 0 && this.travel === 0) return
    const reversed = previousPhase < Math.PI && this.phase >= Math.PI
    // At low frame rates an entire reversal can happen between two renders.
    for (const { x, reach } of wipers) {
      const span = reach - parked
      const lo = parked + Math.min(old, this.travel) * span - 0.007,
        hi = parked + (reversed ? 1 : Math.max(old, this.travel)) * span + 0.007
      for (const f of [this.film, this.residue]) {
        f.globalCompositeOperation = 'destination-out'
        f.beginPath()
        f.arc(x, base, tip, Math.PI + lo, Math.PI + hi)
        f.arc(x, base, heel, Math.PI + hi, Math.PI + lo, true)
        f.fill()
        f.globalCompositeOperation = 'source-over'
      }
      for (const d of this.streams) {
        const dx = x - d.x,
          dy = base - d.y
        const r = dx * dx + dy * dy
        if (r > heel * heel && r < tip * tip) {
          const a = Math.atan2(dy, dx)
          if (a >= lo && a <= hi) d.life = 0
        }
      }
      if (this.travel <= old) continue
      // The outer end leaves a broken line of water beyond the swept area.
      const count = Math.floor((this.travel - old) * span * 155 * p.rain + Math.random())
      for (let i = 0; i < count; i++) {
        const a = parked + (old + Math.random() * (this.travel - old)) * span,
          r = tip + Math.random() ** 2 * 11
        this.bead(this.film, x - r * Math.cos(a), base - r * Math.sin(a), 1 + Math.random() * 2.45, i % 6)
      }
    }
  }
  private run(g: G, dt: number, speed: number) {
    const f = this.film
    f.beginPath()
    for (let i = this.streams.length - 1; i >= 0; i--) {
      const d = this.streams[i]
      d.life -= dt
      if (d.life <= 0 || d.y > 672 || d.y < -10 || d.x < -10 || d.x > 1610) {
        this.idle.push(d)
        this.streams[i] = this.streams[this.streams.length - 1]
        this.streams.pop()
        continue
      }
      // Surface tension makes a rivulet stick, break free and veer with the airflow.
      const slip = Math.max(0, Math.sin(d.life * 5 + d.seed) + 0.34)
      d.speed += (slip * (d.r - 3) * 23 - d.speed) * Math.min(1, 8 * dt)
      const dist = dt * d.speed
      const x = d.x,
        y = d.y
      d.x += dist * ((x - 800) * speed * 0.000038 + Math.sin(y * 0.052 + d.seed) * 0.18)
      d.y += dist * (1 - speed * speed * 0.00155)
      if (dist > 0.05) {
        f.moveTo(x, y)
        f.lineTo(d.x, d.y)
        if (Math.random() < dist * 0.09) this.bead(f, x, y, 1.25, i % 6)
      }
      this.bead(
        g,
        d.x,
        d.y,
        d.r * Math.min(1, d.life * 2),
        Math.floor((d.seed * 6) / tau),
        1 + d.speed * 0.006
      )
    }
    f.lineWidth = 2.3
    f.strokeStyle = '#e0edff19'
    f.stroke()
  }
  paint(g: G, p: Trip, dt: number, day: number) {
    const { rain, v } = p
    this.elapsed += dt
    // Let the last rivulet's trail evaporate before suspending both layers.
    const raining = rain > 0.001
    this.dryTime = raining || this.streams.length ? 0 : this.dryTime + dt
    // Fade a whole generation at once. Rotating two buffers bounds both work and
    // lifetime, so very faint 8-bit alpha residues can't build up on a long drive.
    if (this.dryTime < 6) {
      this.timer += dt / (raining ? 2.8 : 1.35)
      if (this.timer >= 1) {
        const empty = this.residue
        empty.clearRect(0, 0, 1600, 673)
        this.residue = this.film
        this.film = empty
        this.timer -= 1
      }
      if (raining) this.spray(Math.floor(dt * rain * (1510 + 26 * v) + Math.random()))
    }
    this.sweep(dt, p)
    const light = 0.29 + day * 0.68
    g.globalAlpha = light
    if (rain > 0.05) {
      // Persistent trajectories prevent the sparkle of randomly relocated streaks.
      g.beginPath()
      for (let i = 0; i < rain * this.rain.length; i += 3) {
        const z = this.rain[i + 2],
          x0 = this.rain[i] * 1680 - 40
        const y = ((this.rain[i + 1] + this.elapsed * (1.3 + z * 2.7)) % 1) * 730 - 44
        const drift = -0.12 + (x0 - 800) * v * 0.000027
        const x = x0 + (y - 305) * drift
        const len = 6 + z * (14 + v * 0.52)
        g.moveTo(x, y)
        g.lineTo(x + drift * len, y + len)
      }
      g.strokeStyle = '#dfecff39'
      g.lineWidth = 0.86
      g.stroke()
    }
    if (this.dryTime < 6) {
      g.globalAlpha = light * (1 - this.timer)
      g.drawImage(this.residue.canvas, 0, 0, 1600, 672.5)
      g.globalAlpha = light
      g.drawImage(this.film.canvas, 0, 0, 1600, 672.5)
      this.run(g, dt, v)
    }
    g.globalAlpha = 1
    for (const { x, reach } of wipers) {
      g.save()
      g.translate(x, base)
      g.rotate(parked + this.travel * (reach - parked))
      g.drawImage(this.arm, -604, -30)
      g.restore()
    }
  }
}

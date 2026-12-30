import { province, relief, type Province } from './terrain.ts'

export const L = 144,
  LANE = 1.96,
  EDGE = 4.4
export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (t: number) => {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}
export const mod = (a: number, b: number) => ((a % b) + b) % b
export function hash(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}
export function random(seed: number) {
  let n = seed
  return () => hash((n += 0x9e3779b9))
}
const { abs, sin, cos } = Math
export type Kind = 'coffee' | 'fuel' | 'rest' | 'ford'
export interface Stop {
  id: number
  d: number
  kind: Kind
  brand: number
  side: number
}
export class Route {
  a: number
  b: number
  c: number
  seed: number
  private section?: Province
  private sectionS = NaN
  constructor(seed: number) {
    this.seed = seed
    this.a = hash(seed) * 6
    this.b = hash(seed + 33) * 6
    this.c = hash(seed - 16) * 6
  }
  private knots = new Map<number, number>()
  // A uniform cubic B-spline filters tight changes in the terrain-guided
  // alignment. Every chunk evaluates the same four global control points.
  private knot(index: number) {
    const cached = this.knots.get(index)
    if (cached !== undefined) return cached
    if (this.knots.size >= 48) this.knots.delete(this.knots.keys().next().value!)
    const x = this.alignment(index * 14)
    this.knots.set(index, x)
    return x
  }
  x(s: number) {
    const q = s / 14,
      i = Math.floor(q),
      t = q - i,
      a = 1 - t
    return (
      (a * a * a * this.knot(i - 1) +
        (4 - 6 * t * t + 3 * t * t * t) * this.knot(i) +
        (4 - 6 * a * a + 3 * a * a * a) * this.knot(i + 1) +
        t * t * t * this.knot(i + 2)) /
      6
    )
  }
  private alignment(s: number) {
    const land = this.land(s)
    const bend = 0.62 * land.ridge + 0.38 * land.gorge
    const approach = smooth((abs(s - this.near(s).d) - 46) / 112)
    return (
      32 * sin(s / 121 + this.a) +
      11 * sin(s / 61 + this.b) +
      85 * sin(s / 293 + this.c) +
      3.6 * sin(s / 36 + this.a) +
      approach * bend * (29 * sin(s / 42 + this.c + sin(s / 174)) - 13 * land.aspect)
    )
  }
  slope(s: number) {
    return this.x(s + 0.5) - this.x(s - 0.5)
  }
  grade(s: number) {
    const pass = s / 1240 + this.c + 0.38 * sin(s / 2040 + this.b)
    return (
      98 +
      60 * sin(pass) +
      12 * sin(s / 572 + this.a) +
      2.8 * sin(s / 182 + this.b) +
      0.63 * sin(s / 74 + this.a)
    )
  }
  land(s: number) {
    if (!this.section || this.sectionS !== s) {
      this.section = province(s, this.grade(s), this.a, this.b, this.c)
      this.sectionS = s
    }
    return this.section
  }
  y(s: number) {
    const f = this.near(s),
      d = abs(f.d - s)
    // Level the service apron without a discontinuity at the edge of a district.
    const apron = smooth((173 - d) / 145)
    const dip = f.kind === 'ford' ? 2.1 * smooth((156 - d) / 132) : 0
    return mix(this.grade(s), this.grade(f.d), apron * 0.86) - dip
  }
  stop(id: number): Stop {
    const n = this.seed + id * 1977
    // Shuffle later stretches, keeping a fuel stop, a low crossing and a lake per district.
    const district = Math.floor(id / 5)
    const k = mod(
      id * (1 + Math.floor(hash(this.seed + district * 113) * 4) * (district === 0 ? 0 : 1)) +
        (district === 0 ? 0 : Math.floor(hash(this.seed + district * 67) * 5)),
      5
    )
    const kind: Kind =
      k === 0
        ? 'coffee'
        : k === 1
          ? 'fuel'
          : k === 2
            ? 'ford'
            : k === 3
              ? 'rest'
              : hash(n + 14) < 0.5
                ? 'coffee'
                : 'fuel'
    return {
      id,
      d: Math.floor(260 + id * 625 + (hash(n) - 0.5) * 196),
      kind,
      brand: Math.floor(hash(n + 58) * 3),
      side: kind === 'ford' && hash(n + 3) < 0.5 ? -1 : 1,
    }
  }
  near(s: number) {
    const id = Math.round((s - 260) / 625) || 0
    let f = this.stop(id)
    if (abs(s - f.d) > 210) {
      const other = this.stop(id + (s > f.d ? 1 : -1))
      if (abs(s - other.d) < abs(s - f.d)) f = other
    }
    return f
  }
  next(s: number) {
    const f = this.near(s)
    return s > f.d + 5 ? this.stop(f.id + 1) : f
  }
  // The main road, each turnout, the terrain and the driving model share this profile.
  branch(s: number, f = this.near(s)) {
    const ford = f.kind === 'ford'
    return (ford ? 16 : 9.6) * smooth(((ford ? 139 : 68) - abs(s - f.d)) / (ford ? 96 : 47))
  }
  bounds(s: number, sign: number, f = this.near(s)) {
    if (sign !== f.side) return { inner: EDGE, outer: EDGE }
    const b = this.branch(s, f),
      ford = f.kind === 'ford'
    const half = ford ? 2.45 : 3.3
    const apron = ford ? 0 : 29 * smooth((35 - abs(s - f.d)) / 9)
    return { inner: Math.max(EDGE, b - half), outer: Math.max(EDGE, b + half, apron) }
  }
  height(s: number, u: number, f = this.near(s)) {
    const r = abs(u),
      w = u * f.side,
      delta = abs(f.d - s),
      ford = f.kind === 'ford'
    const road = this.y(s)
    // Rounded crown, ~2% crossfall beyond the centreline. The shoulder
    // drains away from the driving lane, then blends into the cut or fill.
    const crown = (v: number) => -0.022 * (Math.hypot(v, 0.48) - 0.48)
    if (r <= EDGE) return road + crown(r)
    const { inner, outer } = this.bounds(s, Math.sign(u), f)
    const branch = this.branch(s, f)
    const raised = ford ? 1.35 * smooth((branch - 7) / 9) : 0
    const join = smooth((outer - EDGE) / 4)
    const crossfall = ford ? -0.009 * Math.min(2.45, abs(r - branch)) ** 2 : 0
    const deck = mix(crown(EDGE), raised + crossfall, join)
    if (r < inner) {
      const t = (r - EDGE) / (inner - EDGE)
      const lip = mix(crown(EDGE), deck, smooth((inner - EDGE) / 2))
      return (
        road + mix(crown(EDGE), lip, smooth(t)) - 0.18 * Math.sin(Math.PI * t) * smooth((inner - EDGE) / 3)
      )
    }
    if (r <= outer) return road + mix(crown(EDGE), deck, smooth((r - EDGE) / 2))
    const flat =
      w > 0
        ? smooth(((ford ? 179 : 99) - delta) / 30) * (ford ? 20 : 35)
        : f.kind === 'fuel'
          ? smooth((128 - delta) / 40) * 31
          : 0
    let h = r > 5 + flat ? relief(s, u, flat, this.land(s)) : 0
    if (f.kind === 'rest' && w < 0 && delta < 202) {
      const shore = smooth((202 - delta) / 65)
      const lake = this.y(f.d) - road
      // Carve a shallow lip on the near side and a wooded terrace opposite.
      const terrace = lake * smooth((r - 5) / 6) - 0.62 * smooth((r - 5) / 5) + Math.max(0, r - 80) * 0.21
      h = mix(h, terrace, shore * (1 - smooth((r - 83) / 148)))
    }
    const water = this.basin(s, u, f)
    // Build a low, closed bank before cutting a stream or a level lake.
    // The lip also bounds the basin where a downhill valley is below lake level.
    const rim = this.basin(s, u, f, 12)
    if (rim > 0) {
      const bank = (f.kind === 'rest' ? this.y(f.d) - road : 0) - 0.36
      h = mix(h, Math.max(h, bank), smooth(rim / 0.02))
    }
    const bed = (f.kind === 'rest' && water > 0 ? this.y(f.d) - road : 0) - 2.35 + sin(u * 0.52) * 0.25
    const run = r - outer
    const shoulder = mix(crown(EDGE), deck, smooth((outer - EDGE) / 2)) - 0.055 * Math.min(1.2, run)
    return road + mix(shoulder, mix(h, bed, water), smooth((run - 0.75) / (raised > 0 ? 5 : 2.4)))
  }
  basin(s: number, u: number, f = this.near(s), margin = 0) {
    if (f.kind !== 'rest' && f.kind !== 'ford') return 0
    const dir = -f.side * u
    const t = s - f.d
    const width = f.kind === 'rest' ? 34 : 8 + 3 * sin(s / 16)
    const center = f.kind === 'rest' ? 45 : 23 + 5 * sin(s / 25 + this.a)
    const headroom = f.kind === 'rest' ? smooth((1.05 + margin * 0.08 - (this.y(f.d) - this.y(s))) / 0.55) : 1
    return (
      headroom *
      smooth((width + margin + 6 - abs(dir - center)) / 8) *
      smooth((183 + margin - abs(t)) / 51) *
      smooth((dir - 7 + margin * 0.12) / 4)
    )
  }
}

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
export interface Crossing {
  id: number
  center: number
  half: number
  depth: number
  water: number
  steel: boolean
}

export class Route {
  private gap?: { id: number; span: Crossing | null }
  // Both ends of a crossing are on 4 m terrain rows. The gap, not the
  // currently loaded chunk, decides its dimensions and its river level.
  crossing(s: number, f = this.near(s)): Crossing | null {
    if (Math.abs(s - f.d) < 112) return null
    const id = s < f.d ? f.id - 1 : f.id
    if (this.gap?.id !== id) {
      const a = this.stop(id), b = this.stop(id + 1)
      const n = this.seed + id * 983
      const center = 16 * Math.round((a.d + b.d) / 32)
      const half = 32 + 8 * Math.floor(hash(n + 68) * 3)
      const clear = (stop: Stop) => Math.abs(center - stop.d) - half >
        (stop.kind === 'rest' || stop.kind === 'ford' ? 196 : 132)
      const depth = 9 + 7 * hash(n + 382)
      this.gap = { id, span: (id === 0 || (id !== -1 && hash(n + 287) < 0.41)) && clear(a) && clear(b)
        ? { id, center, half, depth, water: this.y(center) - depth, steel: hash(n + 44) < 0.5 }
        : null }
    }
    const span = this.gap.span
    return span && Math.abs(s - span.center) <= span.half + 12 ? span : null
  }
  onDeck(s: number) {
    const span = this.crossing(s)
    return span && Math.abs(s - span.center) <= span.half
  }
  terrainHeight(s: number, u: number, f: Stop, span: Crossing | null) {
    const natural = this.height(s, u, f)
    if (!span) return natural
    const bank = abs(s - span.center) / span.half
    const narrowing = smooth((abs(u) - 145) / 95)
    const edge = span.water + 1.8
    const shore = mix(natural, Math.max(natural, edge), narrowing * smooth((1 - bank) / 0.3))
    const carve = smooth((1 - bank) / 0.68) * (1 - narrowing)
    const bottom = span.water - 3.1 + 0.35 * sin(u / 4) + 0.18 * cos(s / 2)
    return mix(shore, Math.min(shore, bottom), carve)
  }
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
  x(s: number) {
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
    return 98 + 60 * sin(pass) + 12 * sin(s / 572 + this.a) + 2.8 * sin(s / 182 + this.b) +
      0.63 * sin(s / 74 + this.a)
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
    const apron = smooth((173 - d) / (f.kind === 'fuel' ? 100 : 145))
    const dip = f.kind === 'ford' ? 2.1 * smooth((156 - d) / 132) : 0
    return mix(this.grade(s), this.grade(f.d), apron * (f.kind === 'fuel' ? 1 : 0.86)) - dip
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
      brand: kind === 'fuel'
        ? mod(2 * district - 1 + (k === 4 ? 1 : 0) + Math.floor(hash(this.seed + 58) * 3), 3)
        : Math.floor(hash(n + 58) * 3),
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
  // One outer strip, from the merge to the full lot. Same boundary rule
  // as the road grid in codex/oregon-road-realism, with a larger fuel apron.
  bounds(s: number, f = this.near(s)) {
    const b = this.branch(s, f)
    const half = f.kind === 'ford' ? 2.45 : 3.3
    const d = abs(s - f.d)
    const lot = f.kind === 'ford' ? 0 : f.kind === 'fuel'
      ? 48 * smooth((47 - d) / 12) : 29 * smooth((35 - d) / 9)
    return { inner: Math.max(EDGE, b - half), outer: Math.max(EDGE, b + half, lot) }
  }
  height(s: number, u: number, f = this.near(s)) {
    const r = abs(u),
      w = u * f.side,
      delta = abs(f.d - s),
      ford = f.kind === 'ford'
    const ramp = ford ? smooth((r - 5) / 10) * smooth((149 - delta) / 88) : 0
    const flat =
      w > 0
        ? smooth(((ford ? 179 : 99) - delta) / 30) * (ford ? 20 : f.kind === 'fuel' ? 54 : 35)
        : f.kind === 'fuel'
          ? smooth((146 - delta) / 44) * 39
          : 0
    let h = r > 5 + flat ? relief(s, u, flat, this.land(s)) : 0
    const road = this.y(s)
    if (f.kind === 'rest' && w < 0 && delta < 202) {
      const shore = smooth((202 - delta) / 65)
      const lake = this.y(f.d) - road
      // Carve a shallow lip on the near side and a wooded terrace opposite.
      const terrace = lake * smooth((r - 5) / 6) - 0.62 * smooth((r - 5) / 5) +
        Math.max(0, r - 80) * 0.21
      h = mix(h, terrace, shore * (1 - smooth((r - 83) / 148)))
    }
    const water = this.basin(s, u, f)
    const bed = (f.kind === 'rest' && water > 0 ? this.y(f.d) - road : 0) - 2.35 + sin(u * 0.52) * 0.25
    return road + ramp * 1.35 + mix(h, bed, water)
  }
  hasRail(s: number) {
    const f = this.near(s)
    return this.basin(s, -23 * f.side, f) > 0.04 || this.basin(s, -44 * f.side, f) > 0.2
  }
  basin(s: number, u: number, f = this.near(s)) {
    if (f.kind !== 'rest' && f.kind !== 'ford') return 0
    const dir = -f.side * u
    const t = s - f.d
    const width = f.kind === 'rest' ? 34 : 8 + 3 * sin(s / 16)
    const center = f.kind === 'rest' ? 45 : 23 + 5 * sin(s / 25 + this.a)
    return smooth((width + 6 - abs(dir - center)) / 8) * smooth((183 - abs(t)) / 51) * smooth((dir - 7) / 4)
  }
}

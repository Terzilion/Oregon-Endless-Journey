import { riverBed, shoreline, crossing } from './hydrology.ts'
import { Route, L, random, smooth, type Stop } from './route.ts'
import { grid, width, sampleGrid, step } from './profile.ts'

export type Instance = [number, number, number, number, number, number]

export function distant(seed: number, id: number) {
  const r = new Route(seed),
    ground = grid(r, id, 16)
  return { id, ground, bed: riverBed(r, id, ground), width }
}

export function generate(seed: number, id: number, density: number) {
  const route = new Route(seed),
    begin = id * L,
    rand = random(Math.imul(134931, id) + seed)
  const trees: Instance[] = [],
    distantTrees: Instance[] = [],
    brush: Instance[] = [],
    rocks: Instance[] = [],
    posts: Instance[] = [],
    poles: Instance[] = []
  const stops: Stop[] = []
  const ground = grid(route, id),
    bed = riverBed(route, id, ground),
    water = shoreline(route, id, bed ?? ground)
  for (let i = 0; i <= L; i += step) {
    const s = begin + i,
      f = route.near(s),
      d = Math.abs(s - f.d)
    const ford = f.kind === 'ford'
    if (i < L && s <= f.d && s + step > f.d) stops.push(f)
    if (i === L) break
    if (s % 20 === 0)
      for (const sign of [-1, 1]) {
        if (sign === f.side && d < (ford ? 156 : 85)) continue
        posts.push([route.x(s) + sign * 5, sampleGrid(ground, i / step, 0, sign * 5).y, -i, 1, sign, 0])
      }
    if (s % 48 === 0) {
      const u = poleOffset(route, s)
      poles.push([route.x(s) + u, sampleGrid(ground, i / step, 0, u).y, -i, 1, s, 0])
    }
  }
  // Sample the actual triangles, including the cut banks. Analytical heights can
  // differ from the interpolated mesh enough to leave the small plants floating.
  const rows = Array.from({ length: L / step + 1 }, (_, i) => route.land(begin + i * step))
  const cover = new Float32Array(ground.length / 5).fill(1)
  // Bake soft occlusion from roots, thickets and stones. Keep the two shared
  // border rows neutral so neighbouring chunks agree without a second pass.
  function shade(s: number, x: number, col: number, radius: number, strength: number) {
    const r = (s - begin) / step
    const lo = Math.max(1, Math.ceil(r - radius / step))
    const hi = Math.min(rows.length - 2, Math.floor(r + radius / step))
    for (let i = lo; i <= hi; i++) {
      const z2 = ((i - r) * step) ** 2
      const offset = i * width
      for (let j = col - 3; j <= col + 4; j++) {
        const k = offset + j
        const d2 = (ground[k * 5] - x) ** 2 + z2
        if (d2 < radius * radius)
          cover[k] = Math.max(0.55, cover[k] - strength * (1 - d2 / (radius * radius)) ** 2)
      }
    }
  }
  function site(s: number, u: number) {
    const row = Math.min(rows.length - 2, Math.floor((s - begin) / step)),
      t = (s - begin) / step - row,
      land = rows[row]
    const { x, y, col, slope } = sampleGrid(ground, row, t, u)
    const next = rows[row + 1],
      open = land.open + t * (next.open - land.open),
      moisture = land.moisture + t * (next.moisture - land.moisture)
    return { x, y, col, slope, open, moisture, land }
  }
  // All exclusion tests run in route coordinates. Keep the verge right up
  // to the driveways, but leave the pavement, signs and parking lots clear.
  const allowed = (u: number, s: number, f: Stop, pad: number) => {
    const d = Math.abs(f.d - s)
    if (Math.abs(u) < 5.35 + pad || route.basin(s, u, f) > 0.012) return false
    if (u * f.side > 0) {
      if (crossing(f, s) && Math.abs(u) < 27 + pad) return false
      if (Math.abs(u * f.side - route.branch(s, f)) < 3.5 + pad) return false
      if (f.kind !== 'ford' && Math.abs(u) < 34 + pad && d < 33 + pad) return false
      if (pad > 1 && Math.abs(u) < 17 && d < (f.kind === 'ford' ? 159 : 87)) return false
    }
    if (f.kind === 'fuel' && u < -10 + pad && u > -36 - pad && d < 94 + pad) return false
    if (pad > 1 && u < 0 && Math.abs(u - poleOffset(route, s)) < pad + 1.3) return false
    return true
  }
  // Reserve trunk and boulder footprints before planting smaller species.
  // Leave half the minimum trunk clearance on either side of chunk borders.
  const spaces = new Map<number, number[][]>()
  function reserve(x: number, s: number, radius: number) {
    const i = Math.floor(x / 4),
      j = Math.floor((s - begin) / 4)
    if (s - begin < radius || begin + L - s < radius) return false
    for (let u = i - 1; u <= i + 1; u++)
      for (let v = j - 1; v <= j + 1; v++) {
        const nearby = spaces.get(u * 64 + v)
        if (nearby?.some(([a, b, r]) => (x - a) ** 2 + (s - b) ** 2 < (radius + r) ** 2)) return false
      }
    const cell = i * 64 + j
    if (!spaces.has(cell)) spaces.set(cell, [])
    spaces.get(cell)!.push([x, s, radius])
    return true
  }
  // Vary stand age and crown height over entire hillsides. The same candidates
  // are visited at every density, so changing the preset only thins the forest.
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 46; j++) {
      const n = j < 14 ? 35 : j < 28 ? 23 : 15
      for (let k = 0; k < n; k++) {
        const s = begin + ((k + 0.16 + 0.68 * rand()) * L) / n,
          r = 8.2 + j * (2.84 + 0.113 * j) + rand() * (2.1 + 0.17 * j),
          u = r * sign,
          a = rand(),
          b = rand(),
          c = rand(),
          tint = rand()
        if (!allowed(u, s, route.near(s), 2.4)) continue
        const { x, y, col, slope, open, moisture, land } = site(s, u)
        const stand =
          Math.sin(s / 31 + route.a + u / 42) * 0.27 +
          Math.sin(u / 18 - s / 21) * 0.14 +
          Math.sin(s / 9 + u / 14) * 0.14
        const gap = sign === land.wall ? 1 - open * 0.36 : (1 - open * 0.99) ** 2
        const canopy = (0.65 + stand + moisture * 0.15) * gap * (1 - smooth((slope - 0.58) * 1.45))
        if (a > density * canopy) continue
        const elevation = smooth((Math.max(land.height, y) - 65) / 175)
        const h =
          (b < 0.13 ? 3.7 + b * 47 : 11 + 24 * b + 8 * stand + moisture * 5) *
          (1 - elevation * 0.25) *
          (sign === land.wall ? 1 : 1 - 0.55 * open)
        if (!reserve(x, s, 0.35 + h * 0.025)) continue
        const group = r < 66 ? trees : distantTrees
        group.push([x, y - 0.22, begin - s, h, c, tint])
        if (r < 90) shade(s, x, col, 2.4 + h * 0.12, 0.33)
      }
    }
    for (let k = 0; k < 2450; k++) {
      const s = begin + rand() * L,
        r = 5.72 + rand() ** 2 * 24,
        u = r * sign,
        chance = rand(),
        species = rand(),
        size = rand(),
        tint = rand()
      if (!allowed(u, s, route.near(s), 0.22)) continue
      const { x, y, col, slope, open, moisture } = site(s, u)
      const clump =
        0.51 +
        0.24 * Math.sin(u * 1.04 + s / 4 + route.c) +
        0.17 * Math.sin(s * 0.36 - u / 4) +
        0.12 * Math.sin(u * 1.4 - s)
      const wet = moisture * 0.65 + clump * 0.48 - slope * 0.19
      if (species < 0.031 + 0.1 * Math.min(1, slope) && r > 6.4) {
        if (chance < density * (0.24 + 0.9 * clump)) {
          const h = 0.19 + size ** 2 * (1.1 + Math.min(0.9, slope))
          if (slope > 1.45 || !reserve(x, s, h * 0.55)) continue
          rocks.push([x, y, begin - s, h, tint, chance])
          shade(s, x, col, h + 1.2, 0.23)
        }
        continue
      }
      if (chance > density * (0.27 + clump * 0.78 + wet * 0.13) * (1 - smooth(slope - 0.42))) continue
      const verge = smooth((r - 5.6) / 3.4)
      const fern = r < 17 && species < (0.11 + wet * 0.39) * (1 - open * 0.64)
      const bush = !fern && species > 0.88 - verge * 0.4 + open * 0.23
      const h = fern
        ? 0.26 + size * 0.56
        : bush
          ? 0.51 + size ** 2 * (1.1 + verge * 1.35)
          : 0.23 + size * 0.58
      // 0/1 are the two grass atlas cells, 2 is salal, 3 uses a separate mesh.
      const kind = fern ? 3 : bush ? 2 : wet + species * 0.5 < 0.59 ? 1 : 0
      if (bush && !reserve(x, s, h * 0.31)) continue
      brush.push([x, y - 0.032, begin - s, h * (0.74 + 0.34 * verge), kind, tint])
      if (bush || fern) shade(s, x, col, 1.2 + h * 0.68, bush ? 0.15 : 0.065)
    }
  }
  return {
    id,
    ground,
    water,
    bed,
    width,
    cover,
    trees: trees.concat(distantTrees),
    closeTrees: trees.length,
    rocks,
    brush,
    posts,
    poles,
    stops,
  }
}
export type Data = ReturnType<typeof generate>
export function poleOffset(route: Route, s: number) {
  const f = route.near(s)
  if (Math.abs(f.d - s) < 182) {
    if (f.side < 0) return -24.5
    if (f.kind === 'rest' || f.kind === 'ford') return -6.68
  }
  return -8.2
}

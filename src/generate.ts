import { Route, L, EDGE, random, smooth, type Stop } from './route.ts'
export type Instance = [number, number, number, number, number, number]
const edge = [
  0, 4.5, 5, 5.6, 6.5, 7.5, 8.5, 9.5, 10.5, 12, 13.5, 15, 17, 19, 21, 23, 26, 29, 32, 36, 41, 47, 54,
  62, 70, 77, 82, 89, 98, 109, 123, 140, 160, 185, 210, 240, 275, 310, 350, 390, 430, 480, 540, 610,
  700, 810, 950, 1120, 1340, 1620, 1950,
]
const cross = edge.slice(1).reverse().map(v => -v).concat(edge)

// Identical border vertices on both meshes, four times fewer rows past the last full chunk.
export function distant(seed: number, id: number) {
  const route = new Route(seed), begin = id * L
  const vertices = new Float32Array((L / 16 + 1) * cross.length * 5)
  let k = 0
  for (let i = 0; i <= L; i += 16) {
    const s = begin + i, f = route.near(s), x = route.x(s), span = route.crossing(s, f)
    for (const u of cross) {
      vertices[k++] = x + u
      vertices[k++] = route.terrainHeight(s, u, f, span) - 0.078
      vertices[k++] = begin - s
      vertices[k++] = u
      vertices[k++] = (begin % 9216) + i
    }
  }
  return { id, ground: vertices, width: cross.length }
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
  const ground: number[] = [],
    street: number[] = [],
    side: number[] = [],
    water: number[] = []
  // Keep the material coordinates small without restarting the surface at every seam.
  const point = (arr: number[], s: number, u: number, h: number) =>
    arr.push(route.x(s) + u, h, begin - s, u, (begin % 9216) + (s - begin))
  for (let i = 0; i <= L; i += 2) {
    const s = begin + i,
      f = route.near(s),
      d = Math.abs(s - f.d),
      y = route.y(s)
    const span = route.crossing(s, f)
    const ford = f.kind === 'ford'
    if (i < L && s <= f.d && s + 2 > f.d) stops.push(f)
    if (i % 4 === 0) {
      for (const u of cross) {
        const h = route.terrainHeight(s, u, f, span)
        point(ground, s, u, h - 0.078)
      }
      // Emit independent 4 m quads only in wet intervals. Never connect
      // separated basins or create any geometry beneath the dry roadway.
      if (i < L) {
        const river = span && Math.abs(s + 2 - span.center) < span.half * 0.55
        const lakeside = (f.kind === 'rest' || ford) && Math.abs(s + 2 - f.d) < 170
        if (river || lakeside) {
          for (const row of [s, s + 4]) {
            if (river) {
              for (const u of [-258, 258]) point(water, row, u, span.water)
            } else {
              const lake = f.kind === 'rest'
              const level = route.y(lake ? f.d : row) - 1.12
              const center = lake ? 45 : 23 + 5 * Math.sin(row / 25 + route.a)
              const width = lake ? 39 : 13 + 3 * Math.sin(row / 16)
              for (const u of [center - width, center + width])
                point(water, row, -f.side * u, level)
            }
          }
        }
      }
    }
    for (const u of [-EDGE, 0, EDGE]) point(street, s, u, y - (0.018 * Math.abs(u)) / EDGE)
    const { inner, outer } = route.bounds(s, f)
    for (const offset of [inner, (inner + outer) / 2, outer]) {
      const u = f.side * offset
      // The seam touches the crown exactly, with no overlapping asphalt.
      const rise = smooth((offset - EDGE) / 1.35)
      point(side, s, u, route.height(s, u, f) - 0.018 + 0.042 * rise)
    }
    if (i === L) break
    if (!span && s % 20 === 0)
      for (const sign of [-1, 1]) {
        if (sign === f.side && d < (ford ? 156 : 85)) continue
        posts.push([route.x(s) + sign * 5, route.y(s), -i, 1, sign, 0])
      }
    if (s % 48 === 0 && !route.onDeck(s)) {
      const u = poleOffset(route, s)
      poles.push([route.x(s) + u, route.height(s, u), -i, 1, s, 0])
    }
  }
  // Sample the actual triangles, including the cut banks. Analytical heights can
  // differ from the interpolated mesh enough to leave the small plants floating.
  const rows = Array.from({ length: L / 4 + 1 }, (_, i) => route.land(begin + i * 4))
  const stride = cross.length * 5
  const cover = new Float32Array(ground.length / 5).fill(1)
  // Bake soft occlusion from roots, thickets and stones. Keep the two shared
  // border rows neutral so neighbouring chunks agree without a second pass.
  function shade(s: number, x: number, col: number, radius: number, strength: number) {
    const r = (s - begin) / 4
    const lo = Math.max(1, Math.ceil(r - radius / 4))
    const hi = Math.min(rows.length - 2, Math.floor(r + radius / 4))
    for (let i = lo; i <= hi; i++) {
      const z2 = ((i - r) * 4) ** 2
      const offset = i * cross.length
      for (let j = col - 3; j <= col + 4; j++) {
        const k = offset + j
        const d2 = (ground[k * 5] - x) ** 2 + z2
        if (d2 < radius * radius)
          cover[k] = Math.max(0.55, cover[k] - strength * (1 - d2 / (radius * radius)) ** 2)
      }
    }
  }
  function site(s: number, u: number) {
    const row = Math.min(rows.length - 2, Math.floor((s - begin) / 4)),
      t = (s - begin) / 4 - row,
      land = rows[row]
    let a = 0, b = cross.length - 1
    while (b - a > 1) {
      const m = (a + b) >> 1
      if (cross[m] < u) a = m
      else b = m
    }
    const width = cross[b] - cross[a],
      v = (u - cross[a]) / width,
      i = row * stride + a * 5 + 1,
      j = i + stride,
      right = v + t > 1,
      dx = right ? ground[j + 5] - ground[j] : ground[i + 5] - ground[i],
      ds = right ? ground[j + 5] - ground[i + 5] : ground[j] - ground[i],
      x = ground[i - 1] + t * (ground[j - 1] - ground[i - 1]) + u - cross[a],
      y = right ? ground[j + 5] - dx * (1 - v) - ds * (1 - t) : ground[i] + dx * v + ds * t
    const next = rows[row + 1],
      slope = Math.hypot(dx / width, ds * 0.25),
      open = land.open + t * (next.open - land.open),
      moisture = land.moisture + t * (next.moisture - land.moisture)
    return { x, y, col: a, slope, open, moisture, land }
  }
  // All exclusion tests run in route coordinates. Keep the verge right up
  // to the driveways, but leave the pavement, signs and parking lots clear.
  const allowed = (u: number, s: number, f: Stop, pad: number) => {
    const d = Math.abs(f.d - s)
    const span = route.crossing(s, f)
    if (span && (Math.abs(u) < 11 || (Math.abs(u) < 260 && Math.abs(span.center - s) < span.half * 0.53))) return false
    if (f.kind === 'fuel' && u > 0 && u < 56 + pad && d < 56 + pad) return false
    if (Math.abs(u) < 5.35 + pad || route.basin(s, u, f) > 0.012) return false
    if (u * f.side > 0) {
      if (Math.abs(u * f.side - route.branch(s, f)) < 3.5 + pad) return false
      const { inner, outer } = route.bounds(s, f)
      if (Math.abs(u) > inner - pad && Math.abs(u) < outer + pad) return false
      if (f.kind !== 'ford' && Math.abs(u) < 34 + pad && d < 33 + pad) return false
      if (pad > 1 && Math.abs(u) < 17 && d < (f.kind === 'ford' ? 159 : 87)) return false
    }
    if (f.kind === 'fuel' && u < -6 + pad && u > -43 - pad && d < 103 + pad) return false
    if (pad > 1 && u < 0 && Math.abs(u - poleOffset(route, s)) < pad + 1.3) return false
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
          a = rand(), b = rand(), c = rand(), tint = rand()
        if (!allowed(u, s, route.near(s), 2.4)) continue
        const { x, y, col, slope, open, moisture, land } = site(s, u)
        const stand = Math.sin(s / 31 + route.a + u / 42) * 0.27 +
          Math.sin(u / 18 - s / 21) * 0.14 + Math.sin(s / 9 + u / 14) * 0.14
        const gap = sign === land.wall ? 1 - open * 0.36 : (1 - open * 0.99) ** 2
        const canopy = (0.65 + stand + moisture * 0.15) * gap * (1 - smooth((slope - 0.58) * 1.45))
        if (a > density * canopy) continue
        const elevation = smooth((Math.max(land.height, y) - 65) / 175)
        const h = (b < 0.13 ? 3.7 + b * 47 : 11 + 24 * b + 8 * stand + moisture * 5) *
          (1 - elevation * 0.25) * (sign === land.wall ? 1 : 1 - 0.55 * open)
        const group = r < 66 ? trees : distantTrees
        group.push([x, y - 0.22, begin - s, h, c, tint])
        if (r < 90) shade(s, x, col, 2.4 + h * 0.12, 0.33)
      }
    }
    for (let k = 0; k < 2450; k++) {
      const s = begin + rand() * L,
        r = 5.72 + rand() ** 2 * 24,
        u = r * sign,
        chance = rand(), species = rand(), size = rand(), tint = rand()
      if (!allowed(u, s, route.near(s), 0.22)) continue
      const { x, y, col, slope, open, moisture } = site(s, u)
      const clump = 0.51 + 0.24 * Math.sin(u * 1.04 + s / 4 + route.c) +
        0.17 * Math.sin(s * 0.36 - u / 4) + 0.12 * Math.sin(u * 1.4 - s)
      const wet = moisture * 0.65 + clump * 0.48 - slope * 0.19
      if (species < 0.031 + 0.1 * Math.min(1, slope) && r > 6.4) {
        if (chance < density * (0.24 + 0.9 * clump)) {
          const h = 0.19 + size ** 2 * (1.1 + Math.min(0.9, slope))
          rocks.push([x, y, begin - s, h, tint, chance])
          shade(s, x, col, h + 1.2, 0.23)
        }
        continue
      }
      if (chance > density * (0.27 + clump * 0.78 + wet * 0.13) * (1 - smooth(slope - 0.42))) continue
      const verge = smooth((r - 5.6) / 3.4)
      const fern = r < 17 && species < (0.11 + wet * 0.39) * (1 - open * 0.64)
      const bush = !fern && species > 0.88 - verge * 0.4 + open * 0.23
      const h = fern ? 0.26 + size * 0.56 : bush ? 0.51 + size ** 2 * (1.1 + verge * 1.35) : 0.23 + size * 0.58
      // 0/1 are the two grass atlas cells, 2 is salal, 3 uses a separate mesh.
      const kind = fern ? 3 : bush ? 2 : wet + species * 0.5 < 0.59 ? 1 : 0
      brush.push([x, y - 0.032, begin - s, h * (0.74 + 0.34 * verge), kind, tint])
      if (bush || fern) shade(s, x, col, 1.2 + h * 0.68, bush ? 0.15 : 0.065)
    }
  }
  return {
    id,
    ground: new Float32Array(ground),
    street: new Float32Array(street),
    side: new Float32Array(side),
    water: new Float32Array(water),
    width: cross.length,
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

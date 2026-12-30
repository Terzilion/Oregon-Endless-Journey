import { L, Route, smooth, mix, type Stop } from './route.ts'
import { width, step, triangles } from './profile.ts'

export function crossing(f: Stop, s: number) {
  return f.kind === 'ford' && Math.abs(s - f.d) < 24
}

// Preserve the driving surface for tyre queries and the elevated span.
// The river bed is a second, continuous surface with matching abutments.
export function riverBed(r: Route, id: number, top: Float32Array) {
  let bed: Float32Array | undefined
  for (let row = 0; row < top.length; row += width * 5) {
    const s = id * L - top[row + 2],
      f = r.near(s)
    if (!crossing(f, s)) continue
    bed ??= top.slice()
    const cut = smooth((24 - Math.abs(s - f.d)) / 7)
    for (let i = row; i < row + width * 5; i += 5) {
      const u = top[i + 3] * f.side
      if (u <= 6 || u >= 26) continue
      const depth = cut * smooth((u - 6) / 6) * (1 - smooth((u - 19) / 7))
      bed[i + 1] = mix(top[i + 1], r.y(s) - 2.34 + 0.09 * Math.sin(u), depth)
    }
  }
  return bed
}

// Clip against each actual terrain triangle. The sign of depth determines
// the shoreline. A canonical edge direction keeps adjoining cuts identical.
export function shoreline(r: Route, id: number, g: Float32Array) {
  const depths = new Float64Array(g.length / 5).fill(-Infinity)
  let wet = false
  for (let row = 0; row < g.length; row += width * 5) {
    const s = id * L - g[row + 2],
      f = r.near(s)
    if (f.kind !== 'rest' && f.kind !== 'ford') continue
    const level = r.y(f.kind === 'rest' ? f.d : s) - 1.12
    for (let k = row; k < row + width * 5; k += 5) {
      const u = g[k + 3],
        side = u * f.side
      const channel = f.kind === 'ford' && Math.abs(s - f.d) <= 24 + step && side >= 5 && side <= 26
      if (!channel && r.basin(s, u, f, 12) <= 0.02) continue
      const d = level - g[k + 1]
      depths[k / 5] = d
      if (d > 0) wet = true
    }
  }
  if (!wet) return new Float32Array()
  const out: number[] = []
  const edge = (a: number, b: number) => {
    if (a > b) [a, b] = [b, a]
    const da = depths[a],
      db = depths[b]
    const t = a === b ? 0 : da / (da - db)
    const p = a * 5,
      q = b * 5
    return [
      mix(g[p], g[q], t),
      mix(g[p + 1] + da, g[q + 1] + db, t),
      mix(g[p + 2], g[q + 2], t),
      a === b ? da : 0,
      mix(g[p + 4], g[q + 4], t),
    ]
  }
  const [faces] = triangles(g, width, false)
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i],
      b = faces[i + 1],
      c = faces[i + 2]
    if (Math.max(depths[a], depths[b], depths[c]) <= 0) continue
    if (Math.min(depths[a], depths[b], depths[c]) === -Infinity) continue
    const polygon: number[][] = []
    for (let j = 0; j < 3; j++) {
      const v = faces[i + j],
        next = faces[i + ((j + 1) % 3)]
      if (depths[v] > 0) polygon.push(edge(v, v))
      if (depths[v] > 0 !== depths[next] > 0) polygon.push(edge(v, next))
    }
    for (let j = 2; j < polygon.length; j++) out.push(...polygon[0], ...polygon[j - 1], ...polygon[j])
  }
  return new Float32Array(out)
}

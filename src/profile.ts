import { EDGE, L, Route, mix, type Stop } from './route.ts'

export const step = 2
const terrain = [
  5, 5.6, 6.5, 7.5, 8.5, 9.5, 10.5, 12, 13.5, 15, 17, 19, 21, 23, 26, 29, 32, 36, 41, 47, 54, 62, 70, 77, 82,
  89, 98, 109, 123, 140, 160, 185, 210, 240, 275, 310, 350, 390, 430, 480, 540, 610, 700, 810, 950, 1120,
  1340, 1620, 1950,
]
const lanes = [1.1, 2.2, 3.3, EDGE]
const median = 4,
  turnout = 4
export const center = lanes.length + median + turnout + terrain.length
export const width = center * 2 + 1

// Sorted sections. The two median and turnout bands pinch to zero width at
// merges. The apron expands the outer band instead of intersecting a second mesh.
function half(r: Route, s: number, f: Stop, sign: number) {
  const { inner, outer } = r.bounds(s, sign, f)
  const offsets = [...lanes]
  for (let i = 1; i <= median; i++) offsets.push(mix(EDGE, inner, i / median))
  for (let i = 1; i <= turnout; i++) offsets.push(mix(inner, outer, i / turnout))
  for (const u of terrain) offsets.push(Math.max(outer, u))
  return offsets
}
function offsets(r: Route, s: number, f: Stop) {
  return half(r, s, f, -1)
    .reverse()
    .map((v) => -v)
    .concat(0, half(r, s, f, 1))
}

export function surfaceBand(column: number) {
  const k = Math.floor(Math.abs(column + 0.5 - center))
  if (k < lanes.length) return 1
  if (k >= lanes.length + median && k < lanes.length + median + turnout) return 2
  return 0
}

function sections(route: Route, begin: number, length: number, spacing: number) {
  const vertices = new Float32Array((length / spacing + 1) * width * 5)
  let k = 0
  for (let i = 0; i <= length; i += spacing) {
    const s = begin + i,
      f = route.near(s),
      x = route.x(s)
    for (const u of offsets(route, s, f)) {
      vertices[k++] = x + u
      vertices[k++] = route.height(s, u, f)
      vertices[k++] = begin - s
      vertices[k++] = u
      vertices[k++] = (begin % 9216) + i
    }
  }
  return vertices
}
export function grid(route: Route, id: number, spacing = step) {
  return sections(route, id * L, L, spacing)
}

// The diagonal joins the right vertex on row A to the left on row B.
// Varying widths at a junction require barycentrics in x,s (not bilinear UVs).
export function sampleGrid(g: Float32Array, row: number, t: number, u: number) {
  const start = row * width * 5,
    next = start + width * 5
  const x = mix(g[start + center * 5], g[next + center * 5], t) + u
  let a = 0,
    b = width - 1
  while (b - a > 1) {
    const m = (a + b) >> 1
    if (mix(g[start + 5 * m], g[next + 5 * m], t) < x) a = m
    else b = m
  }
  const i = start + 5 * a,
    j = next + 5 * a
  const diagonal = mix(g[i + 5], g[j], t)
  const k = x <= diagonal && g[i + 5] > g[i] ? i : j
  const dx = (g[k + 6] - g[k + 1]) / Math.max(1e-6, g[k + 5] - g[k])
  const y = mix(g[i + 6], g[j + 1], t) + (x - diagonal) * dx
  const slope = Math.hypot(dx, (g[j + 1] - g[i + 6] - dx * (g[j] - g[i + 5])) / step)
  return { x, y, col: a, slope }
}

// For sparse queries (signs and cable anchors) outside the active chunk.
export function contact(r: Route, s: number, u: number) {
  const base = Math.floor(s / step) * step
  const rows = sections(r, base, step, step)
  return sampleGrid(rows, 0, (s - base) / step, u)
}

// One index partition per material. Even the last triangle of a taper uses
// the exact same edge as its neighbour. Skip triangles whose base collapses.
export function triangles(points: Float32Array, columns: number, roads: boolean) {
  const groups: number[][] = [[], [], []]
  for (let i = columns; i < points.length / 5; i++) {
    const col = i % columns
    if (!col) continue
    const list = groups[roads ? surfaceBand(col - 1) : 0]
    const a = i - columns
    if (points[5 * a] !== points[5 * (a - 1)]) list.push(a - 1, a, i - 1)
    if (points[5 * i] !== points[5 * (i - 1)]) list.push(i, i - 1, a)
  }
  return groups
}

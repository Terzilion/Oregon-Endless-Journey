import * as T from 'three'
import { L, type Route } from './route'
import type { Chunk } from './world'

const unit = new T.BoxGeometry()
unit.userData.shared = true
const steel = new T.MeshStandardMaterial({ metalness: 0.48, roughness: 0.45 })
const cement = new T.MeshStandardMaterial({ roughness: 0.94 })
const lens = new T.MeshStandardMaterial({ emissive: 0xffb03a, emissiveIntensity: 0.74 })

// Coordinates are offsets from the road centreline, including in turns.
// Shear every chord to meet its neighbour in the same vertical section.
export function buildBridge(chunk: Chunk, route: Route) {
  const start = chunk.idNum * L
  const batches = new Map<T.Material, [T.Matrix4, number][]>()
  function member(s: number, x: number, y: number, w: number, h: number, length: number,
    tint: number, mat = steel, dx = 0, dy = 0) {
    const a = s - length / 2, b = s + length / 2
    const xa = route.x(a), xb = route.x(b), ya = route.y(a), yb = route.y(b)
    const matrix = new T.Matrix4().set(
      w, 0, xa - xb - dx, x + (xa + xb) / 2,
      0, h, ya - yb - dy, y + (ya + yb) / 2,
      0, 0, length, start - s,
      0, 0, 0, 1
    )
    if (!batches.has(mat)) batches.set(mat, [])
    batches.get(mat)!.push([matrix, tint])
  }
  for (let s = start; s < start + L; s += 2) {
    const span = route.crossing(s)
    if (!span) continue
    const t = s - span.center + span.half
    if (t < 0 || t >= span.half * 2) continue
    const green = span.steel ? 0x426b61 : 0x745143
    member(s + 1, 0, -0.25, 9.84, 0.45, 2, 0x89857d, cement)
    for (const k of [-1, 1]) {
      member(s + 1, k * 4.52, 0.082, 0.58, 0.22, 2, 0xbeb9ac, cement)
      member(s + 1, k * 4.56, 0.59, 0.14, 1, 0.14, 0x868881)
      for (const y of [0.51, 0.94]) {
        member(s + 1, k * 4.39, y, 0.215, 0.184, 2, 0xa2a6a4)
        member(s + 1, k * 4.27, y + 0.05, 0.05, 0.044, 2, 0xc3c5bf)
      }
      if (t % 8 === 0) member(s + 1, k * 4.54, 1.15, 0.12, 0.15, 0.1, 0xffdb94, lens)
      for (const offset of [1.52, 4.03]) {
        member(s + 1, k * offset, -1.02, 0.165, 1.1, 2, green)
        member(s + 1, k * offset, -1.57, 0.6, 0.102, 2, green)
      }
      if (!span.steel) continue
      member(s + 1, k * 4.88, 6.8, 0.39, 0.38, 2, green)
      const rise = t % 16 < 8 ? 1 : -1
      member(s + 1, k * 4.89, 3.4 + (t % 8 - 3) * 0.85 * rise, 0.28, 0.49, 2, green, steel, 0, 1.7 * rise)
      member(s + 1, k * (t % 8 - 3) * 1.22, 6.74, 0.2, 0.17, 2, green, steel, 2.44 * k)
    }
    const last = t === 2 * span.half - 2
    if (t % 8 !== 0 && !last) continue
    const at = last ? s + 2 : s
    if (span.steel) {
      for (const k of [-1, 1]) {
        member(at, k * 4.88, 3.32, 0.35, 7.1, 0.33, green)
        for (const h of [0.41, 6.45]) {
          member(at, k * 4.88, h, 0.42, 0.93, 1.05, green)
          for (const j of [-1, 1]) for (const dy of [-0.29, 0.29])
            member(at + j * 0.38, k * 4.88, h + dy, 0.464, 0.073, 0.073, 0x32473f)
        }
      }
      member(at, 0, 6.6, 9.7, 0.46, 0.33, green)
    }
    if (!t || last) {
      member(at, 0, -1.86, 10.1, 3.65, 1.08, 0x787777, cement)
      member(at, 0, 0.005, 8.44, 0.016, 0.088, 0x333333)
    } else if (t % 24 === 0 && 2 * span.half - t >= 12) {
      const h = route.y(at) - span.water + 3.5
      member(at, 0, -2.05, 9.6, 0.92, 1.9, 0x9d9a90, cement)
      for (const x of [-3, 3]) member(at, x, -2 - h / 2, 1.46, h, 1.43, 0x85837c, cement)
    }
  }
  const color = new T.Color()
  for (const [mat, pieces] of batches) {
    const mesh = new T.InstancedMesh(unit, mat, pieces.length)
    pieces.forEach(([matrix, tint], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color.setHex(tint))
    })
    mesh.castShadow = mesh.receiveShadow = true
    chunk.add(mesh)
  }
}

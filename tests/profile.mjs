import test from 'node:test'
import assert from 'node:assert/strict'
import { surfaceBand, grid, width, step, center, triangles, sampleGrid, contact } from '../src/profile.ts'
import { Route, L, EDGE } from '../src/route.ts'

test('Shared triangle edges at shoulders, forks, aprons, cuts, banks and LOD boundaries', () => {
  const branches = new Set()
  for (const seed of [1970, 1, 23, 4294967295]) {
    const route = new Route(seed)
    const ids = new Set([-1, 0, 28, 63, 64, 10000000, -10000000])
    for (let k = 0; k <= 3; k++) {
      const f = route.stop(k)
      for (let ds = -144; ds <= 144; ds += 144) ids.add(Math.floor((f.d + ds) / L))
      if (f.kind === 'ford') branches.add(f.side)
    }
    for (const id of ids) {
      const g = grid(route, id)
      const far = grid(route, id + 1, 16)
      const faces = triangles(g, width, true)
      const edges = new Map()
      // Count longitudinal edges by position. Collapsed cells may use
      // distinct vertex indices at the same physical seam.
      const canonical = []
      for (let i = 0; i < g.length / 5; i++) {
        const x = g[5 * i]
        canonical[i] = i
        if (i % width) {
          assert.ok(x >= g[5 * i - 5])
          if (x === g[5 * i - 5]) {
            assert.equal(g[5 * i + 1], g[5 * i - 4])
            canonical[i] = canonical[i - 1]
          }
        }
        if (i >= g.length / 5 - width) {
          const j = (i % width) * 5
          assert.equal(x, far[j])
          assert.equal(g[5 * i + 1], far[j + 1])
        }
      }
      for (const [kind, list] of faces.entries()) {
        for (let k = 0; k < list.length; k += 3) {
          const a = list[k],
            b = list[k + 1],
            c = list[k + 2]
          const area =
            (g[b * 5] - g[a * 5]) * (g[a * 5 + 2] - g[c * 5 + 2]) -
            (g[c * 5] - g[a * 5]) * (g[a * 5 + 2] - g[b * 5 + 2])
          assert.ok(area > 0)
          if (kind === 0 && Math.abs(g[a * 5 + 3]) > 36) continue
          for (let h = 0; h < 3; h++) {
            const v = canonical[list[k + h]],
              w = canonical[list[k + ((h + 1) % 3)]]
            const key = Math.min(v, w) * 16384 + Math.max(v, w)
            edges.set(key, (edges.get(key) ?? 0) + 1)
          }
          if (!kind) continue
          // Independent triangle centroid vs the sampler used by the car.
          const t = -(g[a * 5 + 2] + g[b * 5 + 2] + g[c * 5 + 2]) / (3 * step)
          const u = (g[a * 5 + 3] + g[b * 5 + 3] + g[c * 5 + 3]) / 3
          const point = sampleGrid(g, Math.floor(t), t % 1, u)
          assert.ok(Math.abs(point.y - (g[a * 5 + 1] + g[b * 5 + 1] + g[c * 5 + 1]) / 3) < 0.0001)
        }
      }
      for (const [key, count] of edges) {
        const i = Math.floor(key / 16384) * 5,
          j = (key % 16384) * 5
        if (Math.max(Math.abs(g[i + 3]), Math.abs(g[j + 3])) > 29) continue
        if (g[i + 2] === g[j + 2] && (g[i + 2] === 0 || g[i + 2] === -L)) continue
        assert.equal(count, 2, `open or overlapping seam at ${seed}, ${id * L - g[i + 2]}, u=${g[i + 3]}`)
      }
      const s = id * L + 77
      for (const u of [-EDGE, 0, EDGE, 8.2]) {
        assert.equal(contact(route, s, u).y, sampleGrid(g, 38, 0.5, u).y)
        if (u) assert.ok(g[center * 5 + 1] > g[(center + Math.sign(u) * 4) * 5 + 1])
      }
    }
  }
  assert.equal(branches.size, 2)
})

test('Moving car crosses rebase boundaries through a full wet and dry cycle', async () => {
  const { Drive, newTrip, forecastStep } = await import('../src/drive.ts')
  const trip = newTrip(1970, 16, 5)
  trip.s = 9190
  trip.wet = 0
  const car = new Drive(trip)
  car.input('KeyC')
  let id = NaN,
    g
  for (const [forecast, seconds, expected] of [
    [5, 5, 0],
    [2, 75, 1],
    [5, 120, 0],
  ]) {
    trip.forecast = forecast
    for (let i = 0; i < seconds * 20; i++) {
      forecastStep(trip, 0.05, false, 0)
      car.update(0.05)
      const current = Math.floor(trip.s / L)
      if (current !== id) {
        id = current
        g = grid(car.route, id)
      }
      const row = (trip.s - id * L) / step
      const { col, y } = sampleGrid(g, Math.floor(row), row % 1, trip.u)
      assert.ok(Number.isFinite(y))
      assert.ok(surfaceBand(col) > 0)
    }
    assert.equal(trip.wet, expected)
    assert.equal(trip.pool, expected)
  }
  assert.ok(trip.s > 11400)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { L, Route } from '../src/route.ts'
import { shoreline, riverBed } from '../src/hydrology.ts'
import { grid, width, step, sampleGrid } from '../src/profile.ts'

test('Lake and river boundaries close against their triangle beds', () => {
  let edges = 0,
    spans = 0
  for (const seed of [1970, 37, 8, 98971]) {
    const r = new Route(seed)
    for (const key of [2, 3, 2000002, 2000003]) {
      const f = r.stop(key)
      if (!['ford', 'rest'].includes(f.kind)) continue
      const center = Math.floor(f.d / L)
      for (let id = center - 1; id <= center + 1; id++) {
        const top = grid(r, id)
        const bed = riverBed(r, id, top) ?? top
        const distant = grid(r, id, 16)
        const far = riverBed(r, id, distant) ?? distant
        for (const row of [0, -width * 5])
          assert.deepEqual(
            bed.slice(row, row ? undefined : width * 5),
            far.slice(row, row ? undefined : width * 5)
          )
        const sheet = shoreline(r, id, bed)
        assert.equal(sheet.length % 15, 0)
        if (id === center) assert.ok(sheet.length)
        const boundary = new Map()
        for (let i = 0; i < sheet.length; i += 5) {
          const j = i % 15 === 10 ? i - 10 : i + 5
          const [x, y, z, depth] = sheet.slice(i, i + 4)
          assert.ok(depth >= 0 && z <= 0 && z >= -L && Number.isFinite(x + y))
          const row = Math.min(L / step - 1, Math.floor(-z / step)),
            fraction = -z / step - row
          const centerline = sampleGrid(bed, row, fraction, 0).x
          const bottom = sampleGrid(bed, row, fraction, x - centerline)
          assert.ok(
            Math.abs(y - bottom.y - depth) < 0.00015,
            'Water detached from bed ' + [seed, id, x, z, y, depth, bottom.y]
          )
          if (f.kind === 'rest') assert.ok(Math.abs(y - (r.y(f.d) - 1.12)) < 0.00003)
          const a = sheet.slice(i, i + 3).join(','),
            b = sheet.slice(j, j + 3).join(',')
          if (!boundary.delete(b + ' ' + a)) boundary.set(a + ' ' + b, [z, sheet[j + 2], depth, sheet[j + 3]])
        }
        for (const [a, b, c, d] of boundary.values()) {
          if (a === b && (a === 0 || a === -L)) continue
          assert.ok(c === 0 && d === 0, 'Open shore ' + [seed, id, a, b, c, d])
          edges++
        }
        if (id === center && f.kind === 'ford') {
          const row = Math.floor((f.d - id * L) / step)
          const u = f.side * 16
          assert.ok(sampleGrid(top, row, 0, u).y - sampleGrid(bed, row, 0, u).y > 3)
          spans++
        }
      }
    }
  }
  assert.ok(edges > 200 && spans >= 4)
})

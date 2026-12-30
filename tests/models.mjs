import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('Blender meshes have valid indices and finite positions and normals', () => {
  const b = Buffer.concat(['oregon', 'forecourt'].map((name) =>
    readFileSync(new URL('../src/art/' + name + '.bin', import.meta.url))))
  const names = new Set()
  for (let at = 0; at < b.length;) {
    const name = b.toString('ascii', at, at + 16).split('\0')[0]
    assert.ok(name && !names.has(name), name)
    names.add(name)
    const n = b.readUInt32LE(at + 16),
      count = b.readUInt32LE(at + 20)
    at += 24
    assert.ok(n > 0 && n < 65536 && count > 0 && count % 3 === 0)
    assert.ok(at + n * 24 + count * 2 <= b.length)
    for (let j = 0; j < n; j++, at += 24) {
      for (let k = 0; k < 3; k++) assert.ok(Number.isFinite(b.readFloatLE(at + 4 * k)), name)
      const normal = Math.hypot(b.readInt8(at + 16), b.readInt8(at + 17), b.readInt8(at + 18))
      assert.ok(Math.abs(normal - 127) < 1.5, name + ' has a degenerate normal')
    }
    for (let j = 0; j < count; j++, at += 2) assert.ok(b.readUInt16LE(at) < n, name)
  }
  for (const name of [
    'dash',
    'rim',
    'brightwork',
    'cushion',
    'knob',
    'door',
    'latch',
    'cedar',
    'hardware',
    'lens',
    'marker',
    'rail',
    'support',
    'terminal',
    'pump', 'pumpPaint', 'pumpLight', 'fittings',
    'canopy', 'fascia', 'stripLight', 'ceiling',
    'bin', 'planter', 'locker', 'sconce', 'sconceLight', 'espresso', 'shelf',
    'wagonPaint', 'autoGlass', 'wheels',
  ])
    assert.ok(names.has(name), name)
})

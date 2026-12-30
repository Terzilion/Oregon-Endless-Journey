import test from 'node:test'
import assert from 'node:assert/strict'
import { Route, L, LANE } from '../src/route.ts'
import { generate, distant } from '../src/generate.ts'
import { Drive, newTrip, forecastStep } from '../src/drive.ts'

test('Mountain LOD preserves the full terrain borders', () => {
  for (const id of [-1, 0, 9, 15, 63, 10000000]) {
    const near = generate(1970, id, 0.93)
    const far = distant(1970, id)
    const n = near.width * 5
    assert.deepEqual(near.ground.slice(0, n), far.ground.slice(0, n))
    assert.deepEqual(near.ground.slice(-n), far.ground.slice(-n))
  }
})
test('Generation depends on the seed and chunk, never visit order', () => {
  const a = generate(1970, 2, 0.86)
  const b = generate(1971, 2, 0.86)
  assert.deepEqual(generate(1970, 2, 0.86), a)
  assert.notDeepEqual(a.ground, b.ground)
  assert.notDeepEqual(a.trees, b.trees)
})
test('Positions of all strip boundaries coincide after origin shifts', () => {
  for (const id of [-2, 0, 1, 6, 9, 10, 14, 15, 62, 63, 10000000]) {
    const a = generate(1970, id, 0.8),
      b = generate(1970, id + 1, 0.8)
    const shore = (data, z) => {
      const set = new Set()
      for (let i = 0; i < data.water.length; i += 5)
        if (data.water[i + 2] === z) set.add([data.water[i], data.water[i + 1], data.water[i + 3]].join(','))
      return set
    }
    assert.deepEqual(shore(a, -L), shore(b, 0))
    assert.deepEqual(
      (a.bed ?? a.ground).slice(-a.width * 5).filter((_, i) => i % 5 < 2),
      (b.bed ?? b.ground).slice(0, b.width * 5).filter((_, i) => i % 5 < 2)
    )
    for (const [name, n] of [['ground', a.width]]) {
      const last = a[name].slice(-n * 5),
        first = b[name]
      for (let j = 0; j < n * 5; j += 5) {
        assert.equal(last[j], first[j])
        assert.equal(last[j + 1], first[j + 1])
        assert.equal(last[j + 2] + L, first[j + 2])
      }
    }
  }
})
test('Objects clear the main road, side lanes, service lots and water', () => {
  for (const seed of [1970, 0, 23, 4294967295]) {
    const r = new Route(seed)
    for (let id = 0; id < 23; id++) {
      const c = generate(seed, id, 1.13)
      for (const [x, , z] of [...c.trees, ...c.rocks, ...c.brush]) {
        const s = L * id - z,
          f = r.near(s),
          u = x - r.x(s),
          a = u * f.side
        assert.ok(Math.abs(u) > 5.5)
        assert.ok(r.basin(s, u, f) <= 0.041)
        assert.ok(Math.abs(a - r.branch(s, f)) > 3.32)
        if (f.kind !== 'ford' && Math.abs(f.d - s) < 32) assert.ok(a < 0 || a > 32)
      }
    }
  }
})
test('A complete drive can visit two services and rejoin without drift', () => {
  const p = newTrip(),
    drive = new Drive(p)
  drive.input('KeyC')
  for (const id of [0, 1]) {
    const f = drive.route.stop(id)
    for (let i = 0; i < 5000 && !drive.service; i++) {
      if (drive.canTurn && drive.next.id === id) drive.interact()
      drive.update(0.04)
    }
    assert.equal(drive.service.id, id)
    assert.equal(p.s, f.d)
    assert.equal(p.u, 9.6)
    assert.equal(p.v, 0)
    assert.ok(p.parked)
    drive.depart()
    for (let i = 0; i < 500 && drive.turning; i++) drive.update(0.04)
    assert.equal(p.turn, null)
    assert.equal(p.u, LANE)
    assert.ok(p.v > 0)
  }
})
test('High water detours on either side, dry weather drains the road', () => {
  const sides = new Set()
  for (let n = 1; n < 9; n++) {
    const p = newTrip(n, 16, 6),
      car = new Drive(p),
      f = car.route.stop(2)
    for (let i = 0; i < 420; i++) forecastStep(p, 0.1, false, 12)
    assert.ok(car.closed)
    car.input('KeyC')
    p.s = f.d - 226
    p.v = 16
    let pass = false
    for (let i = 0; i < 1400; i++) {
      car.update(0.04)
      if (Math.abs(p.s - f.d) < 2) {
        pass = true
        assert.ok(Math.abs(p.u - 16 * f.side) < 0.001)
        sides.add(f.side)
      }
    }
    assert.ok(pass)
    assert.equal(car.turning, null)
    assert.equal(p.u, LANE)
    p.forecast = 5
    for (let i = 0; i < 1350; i++) forecastStep(p, 0.1, false, 12)
    assert.ok(!car.closed)
    assert.equal(p.pool, 0)
    assert.equal(p.wet, 0)
  }
  assert.equal(sides.size, 2)
})
test('Manual acceleration, lateral input, braking, parking and auto resume', () => {
  const p = newTrip(),
    car = new Drive(p)
  car.input('KeyW')
  car.input('KeyA')
  for (let i = 0; i < 70; i++) car.update(0.04)
  assert.ok(p.u < LANE)
  assert.ok(!p.auto)
  assert.ok(p.v > 8)
  car.keys.clear()
  car.input('KeyP')
  for (let i = 0; i < 60; i++) car.update(0.04)
  assert.equal(p.v, 0)
  assert.ok(p.parked)
  car.input('KeyC')
  car.update(0.05)
  assert.ok(p.auto && p.v > 0)
})
test('Long run crosses many shifts and climate transitions without invalid values', () => {
  const p = newTrip(39271, 23, 6),
    car = new Drive(p)
  car.input('KeyC')
  for (let i = 0; i < 40000; i++) {
    forecastStep(p, 0.09, true, 60)
    car.update(0.09)
  }
  assert.ok(p.s > 44000)
  assert.ok(p.cycle > 10)
  assert.ok([p.s, p.u, p.v, p.time, p.fog, car.bank, car.heading].every(Number.isFinite))
  assert.ok(p.time >= 0 && p.time < 24)
})

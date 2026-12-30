import test from 'node:test'
import assert from 'node:assert/strict'
import { Drive, newTrip } from '../src/drive.ts'
import { LANE } from '../src/route.ts'

function run(car, seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) car.update(1 / 60)
}

test('Manual car keeps its world heading through bends, after releasing the wheel and after reload', () => {
  const car = new Drive(newTrip())
  const { p, route } = car
  car.input('KeyC')
  car.input('KeyD')
  run(car, 1)
  assert.equal(p.s, 0)
  assert.equal(car.heading, Math.atan(route.slope(0)))
  car.input('KeyW')
  run(car, 2.2)
  car.keys.clear()
  const yaw = car.heading
  const x = route.x(p.s) + p.u
  const s = p.s
  run(car, 1.6)
  assert.ok(p.u > 10)
  assert.equal(car.heading, yaw)
  assert.ok(Math.abs((route.x(p.s) + p.u - x) * Math.cos(yaw) - (p.s - s) * Math.sin(yaw)) < 1e-8)
  const loaded = new Drive(JSON.parse(JSON.stringify(p)))
  run(loaded, 0.6)
  assert.equal(loaded.heading, yaw)
  assert.equal(loaded.p.auto, false)
  assert.ok(loaded.p.u > p.u)
})

test('U-turns, brake to rest, reverse, parking and recovery stay manual', () => {
  const car = new Drive(newTrip())
  const { p } = car
  car.input('ArrowUp')
  car.input('ArrowLeft')
  run(car, 5)
  assert.ok(Math.cos(car.heading) < 0)
  car.keys.clear()
  const start = p.s
  run(car, 0.5)
  assert.ok(p.s < start)
  car.input('ArrowDown')
  run(car, 5)
  assert.equal(p.v, 0)
  car.keys.clear()
  car.input('KeyP')
  run(car, 0.5)
  car.input('KeyP')
  const s = p.s, distance = p.distance, fuel = p.fuel
  run(car, 1.5)
  assert.equal(p.s, s)
  assert.equal(p.auto, false)
  car.input('KeyS')
  run(car, 1)
  assert.ok(p.v < 0 && p.s > s)
  assert.ok(p.distance > distance && p.fuel < fuel)
  car.input('Backspace')
  run(car, 2)
  assert.equal(p.auto, false)
  assert.equal(p.v, 0)
  assert.equal(p.u, LANE)
})

test('Manual takeover cancels steering and service braking on a selected exit', () => {
  const car = new Drive(newTrip())
  const { p } = car, f = car.next
  p.s = f.d - 125
  p.v = 14
  car.input('KeyE')
  assert.equal(p.turn, f.id)
  run(car, 5.5)
  car.input('KeyC')
  const yaw = car.heading
  run(car, 1.5)
  assert.equal(car.heading, yaw)
  assert.equal(p.turn, null)
  assert.equal(p.auto, false)
  assert.equal(car.service, null)
  car.input('Space')
  run(car, 2)
  car.keys.clear()
  car.input('KeyE')
  run(car, 2)
  assert.equal(p.v, 0)
  assert.equal(p.auto, false)
})

test('Manual stops on either side of the fuel island require E and never start the engine', () => {
  for (const [id, u] of [[0, 9.6], [1, 9.6], [1, 14.5], [3, 10]]) {
    const car = new Drive(newTrip())
    const { p } = car
    car.input('KeyC')
    Object.assign(p, { s: car.route.stop(id).d, u, v: 4 })
    car.input('KeyE')
    assert.equal(car.service, null)
    p.v = 0
    run(car, 1)
    assert.equal(car.service, null)
    car.input('KeyE')
    assert.equal(car.service.id, id)
    car.depart()
    run(car, 2)
    assert.equal(p.auto, false)
    assert.equal(p.v, 0)
    assert.equal(p.u, u)
  }
})

test('Flood warns a manual driver without selecting or following a bypass', () => {
  const car = new Drive(newTrip())
  const { p } = car, f = car.route.stop(2)
  Object.assign(p, { auto: false, pool: 1, s: f.d - 165, v: 10 })
  const yaw = car.heading
  car.input('KeyE')
  run(car, 0.5)
  assert.equal(p.turn, null)
  assert.equal(p.auto, false)
  assert.equal(car.heading, yaw)
})

test('Dispenser blocks a crosswise approach and allows backing out', () => {
  const car = new Drive(newTrip())
  const { p, route } = car
  const s = route.stop(1).d
  Object.assign(p, { auto: false, s, u: 9.6, yaw: Math.PI / 2 + Math.atan(route.slope(s)), v: 14 })
  run(car, 0.3)
  assert.equal(p.v, 0)
  const x = route.x(p.s) + p.u
  car.input('KeyS')
  run(car, 1)
  assert.ok(p.v < 0 && route.x(p.s) + p.u < x)
})

test('A tap between two frames still disables cruise', () => {
  const car = new Drive(newTrip())
  car.input('KeyA')
  car.keys.clear()
  run(car, 1)
  assert.equal(car.p.auto, false)
  assert.equal(car.p.v, 0)
})

test('Older manual saves get a heading once and drop any stale turn', () => {
  const p = newTrip()
  delete p.yaw
  Object.assign(p, { auto: false, turn: 1, s: 841, v: 9, u: 2.16 })
  const car = new Drive(p)
  assert.equal(car.turning, null)
  const original = Math.atan(car.route.slope(p.s))
  run(car, 0.5)
  assert.equal(car.heading, original)
  assert.equal(car.p.auto, false)
})

test('Bridge guard stops a lateral approach in manual mode', () => {
  const car = new Drive(newTrip())
  Object.assign(car.p, { auto: false, s: 592, u: 1.96, v: 10, yaw: Math.PI / 2 })
  run(car, 0.48)
  assert.equal(car.p.v, 0)
  assert.ok(car.p.u > 3.55 && car.p.u < 3.84)
  assert.equal(car.p.auto, false)
})

test('Each pump on all three Shell sites provides manual service from both sides', async () => {
  const { forecourts } = await import('../src/forecourts.ts')
  const car = new Drive(newTrip())
  const { p, route } = car
  const names = new Set()
  for (const id of [1, 4, 5]) {
    const f = route.stop(id)
    const site = forecourts[f.brand]
    names.add(site.name)
    const yaw = -Math.atan(route.slope(f.d))
    for (const [px, z] of site.pumps) for (const side of [-1, 1]) {
      const dx = px + 2.44 * side - 9.6
      const s = f.d + Math.sin(yaw) * dx - Math.cos(yaw) * z
      const u = route.x(f.d) + 9.6 + Math.cos(yaw) * dx + Math.sin(yaw) * z - route.x(s)
      Object.assign(p, { auto: false, v: 0, s, u })
      car.interact()
      assert.equal(car.service?.id, f.id)
      car.depart()
    }
  }
  assert.equal(names.size, 3)
})

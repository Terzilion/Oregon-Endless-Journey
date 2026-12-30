import test from 'node:test'
import assert from 'node:assert/strict'
import { Drive, newTrip } from '../src/drive.ts'

function simulate(hz) {
  const car = new Drive(newTrip())
  const advance = (seconds) => {
    for (let i = 0; i < hz * seconds; i++) car.update(1 / hz, { dynamic: false, rate: 12 })
  }
  advance(2)
  assert.equal(car.p.s, 0)
  assert.equal(car.p.auto, false)
  car.input('KeyW')
  advance(4)
  car.input('KeyA')
  advance(1)
  car.keys.clear()
  advance(1)
  assert.ok(car.p.offset < 0 && car.p.v > 12 && car.gear > 1)
  car.input('KeyC')
  advance(3)
  assert.ok(car.p.auto && Math.abs(car.p.offset) < 0.2)
  car.input('Space')
  advance(4)
  assert.ok(!car.p.auto && car.p.v === 0)
  return [car.p, car.pitch, car.bank, car.steer, car.gear]
}
test('Fixed-step vehicle, suspension and climate at 15, 30, 60 and 144 Hz', () => {
  const base = simulate(60)
  for (const fps of [15, 30, 144]) assert.deepEqual(simulate(fps), base)
})
test('Wet braking extends stopping distance and manual parking does not enable cruise', () => {
  function stop(wet) {
    const p = newTrip()
    p.wet = wet
    p.v = 24
    const car = new Drive(p)
    car.input('Space')
    for (let i = 0; i < 600; i++) car.update(0.01)
    assert.equal(p.v, 0)
    car.keys.clear()
    car.input('KeyP')
    car.input('KeyP')
    car.update(0.25)
    assert.equal(p.auto, false)
    assert.equal(p.v, 0)
    return p.distance
  }
  assert.ok(stop(1) > stop(0) * 1.2)
})
test('Park and cruise discard held throttle, a new steering input cancels cruise', () => {
  const d = new Drive(newTrip())
  d.input('KeyW')
  d.update(1)
  d.input('KeyP')
  d.update(2)
  assert.ok(d.p.parked && d.p.v === 0 && !d.keys.size)
  d.input('KeyC')
  d.update(1)
  assert.ok(d.p.auto && !d.p.parked && d.p.v > 0)
  d.input('KeyD')
  d.update(0.2)
  assert.ok(!d.p.auto && d.wheelAngle > 0)
})
test('Straight steering does not automatically follow highway bends', () => {
  const d = new Drive(newTrip())
  d.input('KeyW')
  d.update(5)
  assert.equal(d.p.auto, false)
  assert.equal(d.wheelAngle, 0)
  assert.ok(d.p.offset < -0.8)
  d.update(5)
  assert.ok(d.p.offset < -4)
  assert.ok(Math.abs(d.p.u) < 3.35)
})

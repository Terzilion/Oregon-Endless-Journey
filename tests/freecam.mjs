import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraDefaults, cameraSettings, Flight } from '../src/freecam.ts'
import { hints, parse } from '../src/commands.ts'

test('Console accepts only known commands, ranges, modes and slot numbers', () => {
  assert.deepEqual(hints('/wea').choices, ['/weather'])
  assert.deepEqual(hints('/weather he').choices, ['/weather heavy-rain'])
  assert.equal(parse('/weather heavy-rain').n, 2)
  assert.equal(parse('/time 17.25').n, 17.25)
  assert.equal(parse('/speed 68').n, 68)
  assert.equal(parse('/orbit off').n, 0)
  assert.equal(parse('/bookmark 5').n, 4)
  assert.equal(parse('/goto 1').n, 0)
  for (const name of ['fog', 'hud', 'photo', 'freeze']) {
    assert.equal(parse('/' + name + ' off').n, 0)
    assert.equal(parse('/' + name + ' on').n, 1)
  }
  for (const name of ['help', 'reset', 'lightning']) assert.equal(parse('/' + name).name, name)
  for (const line of [
    '/time 24',
    '/time -1',
    '/time NaN',
    '/speed 1',
    '/speed 69',
    '/goto 0',
    '/goto 1.5',
    '/bookmark 6',
    '/orbit 1',
    '/orbit 101',
    '/orbit Infinity',
    '/photo',
    '/weather clear now',
    '/constructor',
    '/toString',
    '/lightning on',
    '/help 2',
    '/reset;alert(1)',
    '/speed 2e1',
  ])
    assert.throws(() => parse(line), Error, line)
})

test('Camera defaults migrate old saves, reject invalid values and cap boosted movement', () => {
  assert.deepEqual(cameraSettings(), cameraDefaults())
  const cfg = cameraSettings({ speed: 1e6, sensitivityX: NaN, fov: 0, invert: 1, level: true })
  assert.equal(cfg.speed, 170)
  assert.equal(cfg.sensitivityX, 100)
  assert.equal(cfg.fov, 25)
  assert.equal(cfg.invert, false)
  const flight = new Flight()
  const f = { x: 0, y: 0, s: 1440000000, yaw: 0, pitch: 0.6 }
  flight.move(f, new Set(['KeyW', 'ShiftLeft']), 1, cfg)
  assert.equal(f.s, 1440000510)
  assert.equal(f.y, 0)
  cfg.level = false
  flight.move(f, new Set(['KeyW']), 1, cfg)
  assert.ok(Math.abs(f.y - 170 * Math.sin(0.6)) < 1e-6)
  cfg.smoothing = 100
  cfg.invert = true
  flight.look(100, 50, cfg)
  flight.move(f, new Set(), 0.1, cfg)
  assert.ok(f.yaw < 0 && f.yaw > -0.4 && f.pitch > 0.6 && f.pitch < 0.8)
  const target = () => [f.x - 10 * Math.sin(f.yaw), f.s + 10 * Math.cos(f.yaw)]
  const before = target()
  flight.circle(10)
  for (let i = 0; i < 20; i++) flight.move(f, new Set(), 0.05, cfg)
  assert.ok(target().every((n, i) => Math.abs(n - before[i]) < 1e-5))
  flight.stop()
  const pose = { ...f }
  flight.move(f, new Set(), 1, cfg)
  assert.deepEqual(f, pose)
})

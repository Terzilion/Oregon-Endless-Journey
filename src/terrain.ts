// Continuous fields in metres. Only the sampling grid changes between terrain LODs.
const sat = (x: number) => Math.max(0, Math.min(1, x))
function ease(x: number) {
  const t = sat(x)
  return t * t * (3 - 2 * t)
}
function corner(x: number, z: number) {
  let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(z, 0x85ebca77)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1
}
function noise(x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z)
  const u = ease(x - i),
    v = ease(z - j)
  return (
    (corner(i, j) * (1 - u) + corner(i + 1, j) * u) * (1 - v) +
    (corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u) * v
  )
}
function fbm(x: number, z: number) {
  return (
    0.56 * noise(x, z) +
    0.27 * noise(1.71 * x - z, x + 1.71 * z) +
    0.12 * noise(4.09 * z, -4.09 * x) +
    0.05 * noise(6.7 * x + 4.9 * z, 6.7 * z - 4.9 * x)
  )
}
function ridges(x: number, z: number) {
  let value = 0,
    amp = 0.53,
    weight = 1
  for (let i = 0; i < 5; i++) {
    const crest = 1 - Math.hypot(noise(x, z), 0.085)
    const signal = crest * crest * weight
    value += signal * amp
    weight = sat(1.85 * signal)
    amp *= 0.39
    const t = 1.88 * x - 0.79 * z
    z = 0.79 * x + 1.88 * z
    x = t
  }
  return value
}

export function province(s: number, height: number, a: number, b: number, c: number) {
  const offset = fbm(s / 1040, a * 5)
  const aspect = Math.sin(s / 431 + c + 1.27 + offset * 0.85)
  const spur = Math.cos(s / 284 + b + 1.64 + offset * 0.7)
  const gorge = ease((Math.cos(s / 228 + a - 2.81 + offset) - 0.28) / 0.69)
  const ridge = ease(0.52 + 0.48 * spur + 0.22 * offset + (height - 90) * 0.003)
  const open = ease(0.45 + 0.65 * Math.cos(s / 248 + c - 1.23 + offset) + 0.32 * ridge) * (1 - gorge * 0.87)
  const moisture = sat(0.79 - 0.0026 * height + 0.24 * gorge - 0.21 * open + 0.34 * offset)
  return { height, ridge, gorge, open, moisture, wall: aspect < 0 ? -1 : 1, aspect, a, b }
}
export type Province = ReturnType<typeof province>

// A road bench between an exposed rock cut and a drainage. Incision follows the
// warped ridge field so that gullies widen downhill and leave a skirt of talus.
export function relief(s: number, u: number, bank: number, p: Province) {
  const r = Math.abs(u),
    run = Math.max(0, r - 5 - bank)
  if (!run) return 0
  const wall = ease(0.5 + Math.sign(u) * p.aspect * 1.7)
  const spur = p.ridge * wall,
    valley = (1 - wall) * p.open
  const x = u + p.a * 791,
    z = s + p.b * 617
  const dx = 54 * fbm(x / 266, z / 282)
  const dz = 38 * fbm(z / 233, x / 181)
  const w = x + dx,
    t = z + dz
  const drain = Math.abs(noise(w / 91, t / 74))
  const channel = (1 - ease(drain * 3.8)) * ease(run / 42)
  const shelf = Math.max(0, run - 2.4 - 3.2 * (1 + noise(x * 0.063, z * 0.037)))
  const basalt = ease(shelf / (9 + 12 * drain)) * (0.78 + 0.22 * noise(w / 19, t / 26))
  const cut = (23 * spur + 16 * p.gorge) * basalt
  const hills =
    (0.17 + 0.14 * wall + 0.38 * spur + 0.21 * p.gorge - 0.56 * valley + 0.23 * fbm(w / 95, t / 104)) *
    112 *
    Math.tanh(run / 112)
  const folds = fbm(x / 15 + dx * 0.033, z / 21) * (1.8 + 4.1 * basalt * (spur + p.gorge))
  const near = hills + cut + ease(run / 12) * folds - channel * (5 + 9 * spur + 4 * p.gorge)
  // Open lowlands keep a broad alluvial floor. The foothills develop
  // gradually, leaving the steepest frequencies for nearby outcrops.
  const plain = valley * (1 - p.gorge) * (1 - 0.63 * p.ridge)
  const floor = 5 * fbm(x / 132, z / 185) - 1.8 * channel
  const apron = near + (floor - near) * plain * ease(run / 42)
  const range = ridges(w / 365, t / 452)
  const far =
    (0.23 + 0.84 * range + 0.21 * fbm(w / 436, t / 510)) * (145 + 157 * p.ridge + 75 * p.gorge) - channel * 16
  return apron + (far - apron) * ease((r - 93 - valley * 112) / (468 + plain * 216))
}

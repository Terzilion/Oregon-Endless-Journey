import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { model } from './models'
import { tile, uni } from './materials'
import { clamp, mix, smooth } from './route'
import type { Drive } from './drive'

type Point = [number, number, number]
const { sin, cos, PI, abs } = Math
const rubber = new T.MeshStandardMaterial({ color: 0x191b1d, roughness: 0.84 })
const trim = new T.MeshStandardMaterial({ color: 0x242729, roughness: 0.55, metalness: 0.18 })
const chrome = new T.MeshStandardMaterial({
  color: 0xc2c3bb,
  roughness: 0.27,
  metalness: 0.76,
  envMapIntensity: 3,
})
const paint = new T.MeshPhysicalMaterial({
  color: 0x644139,
  metalness: 0.54,
  roughness: 0.32,
  clearcoat: 1,
  clearcoatRoughness: 0.16,
  envMapIntensity: 3,
  side: T.DoubleSide,
})
const glass = new T.MeshPhysicalMaterial({
  color: 0x304240,
  metalness: 0.18,
  roughness: 0.115,
  clearcoat: 1,
  transparent: true,
  opacity: 0.64,
  depthWrite: false,
  envMapIntensity: 3,
  side: T.DoubleSide,
  forceSinglePass: true,
})
const lamp = new T.MeshStandardMaterial({ color: 0xffe8c1, emissive: 0xffeac6, roughness: 0.14 })
const reverseLens = new T.MeshStandardMaterial({ color: 0xb7bbb4, metalness: 0.31, roughness: 0.28 })
const brake = new T.MeshStandardMaterial({ color: 0x7d1008, emissive: 0xff1306, roughness: 0.22 })
const red = new T.MeshStandardMaterial({ color: 0xa0130d, emissive: 0xff180a, roughness: 0.21 })
const amber = new T.MeshStandardMaterial({
  color: 0xdf6e18,
  emissive: 0xee510a,
  emissiveIntensity: 0.23,
  roughness: 0.31,
})
const leather = new T.MeshStandardMaterial({
  vertexColors: true,
  map: tile('leather'),
  roughnessMap: tile('leather-r'),
  normalMap: tile('leather-n'),
  normalScale: new T.Vector2(0.45, 0.45),
})
const wheelbase = 2.76,
  track = 1.55,
  radius = 0.333

// Single-car batches. Keep each moving assembly independent of static trim.
class Parts {
  parts = new Map<T.Material, T.BufferGeometry[]>()
  add(m: T.Material, g: T.BufferGeometry, x = 0, y = 0, z = 0) {
    if (!this.parts.has(m)) this.parts.set(m, [])
    this.parts.get(m)!.push((g.index ? g.toNonIndexed() : g).translate(x, y, z))
  }
  pad(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    bevel = 0.012,
    roll = 0,
    rx = 0
  ) {
    this.add(m, new RoundedBoxGeometry(w, h, l, 1, bevel).rotateZ(roll).rotateX(rx), x, y, z)
  }
  line(m: T.Material, a: Point, b: Point, r: number) {
    const from = new T.Vector3(...a),
      to = new T.Vector3(...b),
      mid = from.clone().lerp(to, 0.5)
    const bar = new T.CylinderGeometry(r, r, from.distanceTo(to), 8)
    bar.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), to.sub(from).normalize())
    )
    this.add(m, bar, mid.x, mid.y, mid.z)
  }
  // Loft a parametric patch. UVs follow the two surface parameters.
  patch(m: T.Material, n: number, k: number, point: (u: number, v: number) => Point) {
    const pos: number[] = [],
      uv: number[] = [],
      index: number[] = []
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= k; j++) {
        const a = i * (k + 1) + j
        pos.push(...point(i / n, j / k))
        uv.push(i / n, j / k)
        if (i < n && j < k) index.push(a, a + 1, a + k + 1, a + 1, a + k + 2, a + k + 1)
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    g.computeVertexNormals()
    this.add(m, g)
  }
  bake(parent: T.Object3D) {
    for (const [mat, parts] of this.parts) {
      const mesh = new T.Mesh(mergeGeometries(parts), mat)
      mesh.castShadow = !mat.transparent
      mesh.receiveShadow = true
      parent.add(mesh)
    }
  }
}

function rim() {
  const b = new Parts(),
    hub = new T.Group()
  // Section of a 205/65 tyre and its recessed, turned aluminium rim.
  const turn = (m: T.Material, profile: number[][]) => {
    const g = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      48
    )
    b.add(m, g.rotateZ(-PI / 2))
  }
  turn(rubber, [
    [0.19, -0.09],
    [0.236, -0.108],
    [0.285, -0.109],
    [0.318, -0.099],
    [radius, -0.078],
    [radius, 0.078],
    [0.318, 0.099],
    [0.285, 0.109],
    [0.236, 0.108],
    [0.19, 0.09],
  ])
  turn(chrome, [
    [0.175, -0.096],
    [0.201, -0.1],
    [0.21, 0.084],
    [0.211, 0.107],
    [0.204, 0.114],
    [0.192, 0.108],
    [0.188, 0.08],
    [0.17, 0.026],
  ])
  b.add(trim, new T.CylinderGeometry(0.179, 0.179, 0.088, 36).rotateZ(PI / 2))
  b.add(chrome, new T.CylinderGeometry(0.059, 0.064, 0.067, 24).rotateZ(PI / 2), 0.079)
  for (const r of [0.225, 0.29, 0.302])
    b.add(trim, new T.TorusGeometry(r, 0.003, 5, 44).rotateY(PI / 2), 0.105)
  for (let i = 0; i < 10; i++) {
    const t = (i * PI) / 5
    b.pad(chrome, 0.083, 0.118 * cos(t), 0.118 * sin(t), 0.043, 0.159, 0.039, 0.008, 0, t)
    if (i % 2 === 0)
      b.add(
        trim,
        new T.CylinderGeometry(0.011, 0.011, 0.014, 6).rotateZ(PI / 2),
        0.114,
        0.044 * cos(t),
        0.044 * sin(t)
      )
  }
  for (let i = 0; i < 48; i++) {
    const t = (i * PI) / 24
    b.line(
      trim,
      [-0.078, radius * cos(t), radius * sin(t)],
      [0.078, radius * cos(t + 0.04), radius * sin(t + 0.04)],
      0.003
    )
  }
  b.bake(hub)
  return hub
}

function plate() {
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 192
  const g = c.getContext('2d')!
  g.fillStyle = '#dedfd5'
  g.fillRect(0, 0, 384, 192)
  g.fillStyle = '#23384b'
  g.textAlign = 'center'
  g.font = 'bold 34px serif'
  g.fillText('OREGON', 192, 43)
  g.font = 'bold 78px monospace'
  g.fillText('706  PNE', 192, 139, 356)
  g.fillStyle = '#295540'
  for (let i = 0; i < 4; i++) {
    g.beginPath()
    g.moveTo(192, 48 + i * 18)
    g.lineTo(170 - i * 3, 84 + i * 19)
    g.lineTo(214 + i * 3, 84 + i * 19)
    g.fill()
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({ map, roughness: 0.39, emissiveMap: map, emissive: 0x4e4737 })
}

function coachwork(body: T.Group) {
  const b = new Parts()
  const arch = (z: number) => Math.max(0, 1 - ((abs(z) - wheelbase / 2) / 0.408) ** 2)
  const belt = (z: number) => 0.964 - 0.099 * smooth((-z - 0.98) / 1.32) + 0.025 * smooth((z - 0.3) / 1.99)
  const width = (z: number) => 0.891 + 0.019 * arch(z) - 0.056 * smooth((abs(z) - 2.08) / 0.25)
  const point = (side: number, z: number, v: number): Point => {
    const sill = 0.248 + 0.498 * Math.sqrt(arch(z))
    return [
      side * (width(z) - 0.046 * (1 - v) ** 6 - 0.059 * v ** 13 + 0.014 * sin(PI * v)),
      mix(sill, belt(z), v),
      z,
    ]
  }
  b.pad(trim, 0, 0.316, 0, 1.3, 0.232, 4.52, 0.07)
  for (const side of [-1, 1]) {
    b.patch(paint, 144, 14, (u, v) => point(side, mix(-2.31, 2.31, u), v))
    b.patch(paint, 144, 2, (u, v) => {
      const z = mix(-2.31, 2.31, u)
      const edge = point(side, z, 0)
      return [edge[0] - side * 0.27 * v, edge[1], z]
    })
    for (const axle of [-wheelbase / 2, wheelbase / 2]) {
      for (let j = 0; j < 28; j++) {
        const edge = (i: number): Point => {
          const a = (i * PI) / 28,
            z = axle + cos(a) * 0.41
          return [side * (width(z) - 0.006), 0.26 + sin(a) * 0.504, z]
        }
        b.line(trim, edge(j), edge(j + 1), 0.019)
      }
      b.add(
        rubber,
        new T.CylinderGeometry(0.385, 0.385, 0.17, 36, 1, false, 0, PI).rotateZ(PI / 2),
        side * 0.594,
        0.346,
        axle
      )
    }
    b.pad(trim, 0.889 * side, 0.287, 0, 0.053, 0.088, 1.92)
    for (const [z, len] of [
      [0, 1.92],
      [-2.012, 0.454],
      [2.012, 0.454],
    ]) {
      b.pad(trim, side * 0.901, 0.507, z, 0.038, 0.057, len)
      b.pad(chrome, side * 0.922, 0.527, z, 0.009, 0.009, len - 0.024)
    }
    b.pad(chrome, side * 0.88, 0.913, 0.57, 0.022, 0.021, 3.32)
    for (const z of [-0.934, 0.205, 1.042]) {
      const bottom = z > 1 ? 0.59 : 0.31
      for (let i = 0; i < 10; i++) {
        const pin = (j: number): Point => {
          const y = mix(bottom, 0.938, j / 10)
          return [side * (width(z) + 0.014 * sin((PI * (y - 0.248)) / 0.716) + 0.002), y, z]
        }
        b.line(trim, pin(i), pin(i + 1), 0.004)
      }
    }
    for (const z of [0.05, 0.884]) {
      b.pad(trim, side * 0.899, 0.806, z, 0.028, 0.062, 0.197, 0.018)
      b.pad(chrome, side * 0.92, 0.822, z, 0.031, 0.023, 0.163, 0.01)
    }
    // Side glazing and rubber channels follow the taper of the greenhouse.
    const windowPoint = (u: number, v: number): Point => [
      side * (0.838 - 0.118 * v + 0.02 * sin(PI * v)),
      0.951 + 0.564 * v,
      mix(-1.043 + 0.535 * v, 2.28 - 0.247 * v, u),
    ]
    b.patch(glass, 12, 8, windowPoint)
    for (const v of [0, 1]) b.line(trim, windowPoint(0, v), windowPoint(1, v), 0.024)
    for (const z of [0.204, 1.25]) {
      b.line(trim, [0.847 * side, 0.938, z], [0.735 * side, 1.527, z], 0.05)
      b.line(paint, [0.871 * side, 0.938, z], [0.759 * side, 1.527, z], 0.032)
    }
    for (const u of [0, 1]) b.line(paint, windowPoint(u, 0), windowPoint(u, 1), u ? 0.081 : 0.052)
    b.line(trim, [0.83 * side, 0.975, -0.904], [0.98 * side, 1.02, -0.818], 0.027)
    b.pad(paint, side * 1.005, 1.069, -0.803, 0.207, 0.135, 0.116, 0.048)
    b.pad(chrome, side * 1.005, 1.067, -0.743, 0.18, 0.108, 0.014, 0.006)
    // Raised luggage rails and mounting feet.
    b.line(trim, [side * 0.564, 1.654, -0.234], [side * 0.564, 1.654, 1.767], 0.021)
    for (const z of [-0.225, 0.83, 1.768]) b.pad(trim, side * 0.564, 1.614, z, 0.063, 0.092, 0.146, 0.021)
    b.line(chrome, [side * 0.707, 0.886, -2.262], [side * 0.707, 0.981, -1.03], 0.005)
    for (const z of [-1.22, -1.34]) b.line(trim, [side * 0.27, 0.961, z], [side * 0.61, 0.956, z], 0.008)
    b.pad(trim, side * 0.582, 0.679, -2.313, 0.489, 0.234, 0.065, 0.028)
    b.pad(lamp, side * 0.548, 0.68, -2.348, 0.381, 0.176, 0.052, 0.025)
    b.pad(amber, side * 0.784, 0.68, -2.33, 0.084, 0.173, 0.087, 0.017)
    for (let j = 0; j < 10; j++)
      b.pad(chrome, side * (0.39 + j * 0.035), 0.68, -2.375, 0.003, 0.15, 0.003, 0.001)
    b.pad(lamp, side * 0.584, 0.396, -2.404, 0.182, 0.067, 0.017, 0.007)
    b.pad(trim, side * 0.683, 0.738, 2.315, 0.286, 0.404, 0.055, 0.022)
    for (const [j, m] of [red, reverseLens, brake, amber].entries())
      b.pad(m, side * 0.683, 0.597 + 0.093 * j, 2.346, 0.25, 0.085, 0.046, 0.013)
    b.line(trim, [side * 0.69, 0.983, 2.307], [side * 0.629, 1.496, 2.066], 0.017)
  }
  b.patch(paint, 24, 16, (u, v) => {
    const z = mix(-2.31, 2.31, u),
      t = v * 2 - 1
    return [t * (width(z) - 0.056), belt(z) + 0.025 * (1 - t * t), z]
  })
  b.patch(paint, 20, 20, (u, v) => {
    const a = 2 * v - 1,
      z = mix(-0.51, 2.075, u)
    return [0.757 * a, 1.518 + 0.078 * (1 - a ** 6) + 0.019 * sin(PI * u), z]
  })
  for (const z of [0.019, 1.491]) b.pad(trim, 0, 1.669, z, 1.253, 0.035, 0.063)
  for (const sign of [-1, 1]) {
    b.pad(trim, 0, 0.402, sign * 2.316, 1.815, 0.188, 0.17, 0.052)
    b.pad(chrome, 0, 0.477, sign * 2.316, 1.774, 0.018, 0.183, 0.007)
    b.pad(paint, 0, 1.526, sign < 0 ? -0.491 : 2.045, 1.502, 0.126, 0.112, 0.036)
    b.patch(glass, 16, 12, (u, v) => [
      (2 * u - 1) * mix(0.834, 0.723, v),
      0.956 + 0.565 * v,
      (sign < 0 ? mix(-1.043, -0.51, v) : mix(2.293, 2.059, v)) + sign * 0.043 * sin(PI * u) * sin(PI * v),
    ])
    b.pad(paint, 0, sign < 0 ? 0.575 : 0.63, 2.28 * sign, 1.681, sign < 0 ? 0.591 : 0.714, 0.08, 0.034)
    b.pad(trim, 0, 0.674, 2.332 * sign, 0.605, 0.278, 0.047)
    b.add(
      plateMaterial,
      new T.PlaneGeometry(0.319, 0.16).rotateY(sign < 0 ? PI : 0),
      0,
      sign < 0 ? 0.399 : 0.678,
      sign * (sign < 0 ? 2.405 : 2.357)
    )
  }
  for (let j = -7; j <= 7; j++) b.pad(chrome, j * 0.036, 0.68, -2.36, 0.009, 0.223, 0.015, 0.003)
  b.pad(chrome, 0, 0.68, -2.378, 0.403, 0.019, 0.016, 0.005, -0.51)
  b.pad(trim, 0, 0.68, -2.391, 0.082, 0.08, 0.013)
  b.pad(trim, 0, 0.855, 2.338, 0.314, 0.048, 0.045)
  b.pad(brake, 0, 1.493, 2.096, 0.38, 0.034, 0.03)
  b.line(trim, [-0.1, 1.023, 2.319], [0.428, 1.09, 2.293], 0.012)
  for (const side of [-1, 1]) b.line(trim, [side * 0.598, 1.519, -0.5], [side * 0.598, 1.519, 2.02], 0.017)
  b.bake(body)
  const cockpit = new T.Group()
  cockpit.position.set(-0.36, 1.252, 0.18)
  cockpit.add(new T.Mesh(model('dash'), new T.MeshStandardMaterial({ vertexColors: true })))
  for (const x of [0, 0.72])
    for (const z of [0.08, 1.08]) {
      const seat = new T.Mesh(model('cushion'), leather)
      seat.position.set(x, 0, z)
      cockpit.add(seat)
    }
  body.add(cockpit)
}
const plateMaterial = plate()

// The tyre contacts remain on the actual triangulated surface. Body motion is
// independent, so braking dive doesn't pull the rear tyres off the pavement.
export class Wagon extends T.Group {
  body = new T.Group()
  wheels: T.Group[] = []
  private blades: T.Group[] = []
  private cloud: T.Points
  private contactPatch: T.Mesh
  constructor() {
    super()
    this.add(this.body)
    coachwork(this.body)
    for (const x of [-0.203, 0.538]) {
      const arm = new T.Group(),
        axis = new T.Group(),
        parts = new Parts()
      axis.position.set(x, 0.969, -1.053)
      axis.rotation.x = 0.759
      parts.line(trim, [0, 0, 0], [-0.355, 0.018, -0.028], 0.009)
      parts.line(trim, [-0.112, 0.03, -0.01], [-0.614, 0.047, -0.012], 0.012)
      parts.bake(arm)
      this.blades.push(arm)
      axis.add(arm)
      this.body.add(axis)
    }
    const wheel = rim()
    for (const axle of [-1, 1])
      for (const side of [-1, 1]) {
        const group = wheel.clone()
        group.position.set((side * track) / 2, radius, (axle * wheelbase) / 2)
        this.wheels.push(group)
        this.add(group)
      }
    const patch = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      vertexShader:
        'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 v;void main(){float a=1.-smoothstep(.53,1.,length(pow(abs(v),vec2(3.))));gl_FragColor=vec4(.012,.009,.008,a*.72);}',
    })
    this.contactPatch = new T.Mesh(new T.PlaneGeometry(2.45, 5.35, 6, 12).rotateX(-PI / 2), patch)
    this.add(this.contactPatch)
    const spray = new T.BufferGeometry()
    spray.setAttribute('position', new T.BufferAttribute(new Float32Array(420 * 3), 3))
    this.cloud = new T.Points(
      spray,
      new T.ShaderMaterial({
        uniforms: { amount: { value: 0 } },
        transparent: true,
        depthWrite: false,
        vertexShader:
          'void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(34./max(1.,-p.z),1.,11.);}',
        fragmentShader:
          'uniform float amount;void main(){float a=1.-smoothstep(.08,.51,length(gl_PointCoord-.5));gl_FragColor=vec4(.75,.79,.78,a*amount);}',
      })
    )
    this.cloud.frustumCulled = false
    this.add(this.cloud)
  }
  update(d: Drive, origin: number, base: Point, height: (s: number, x: number) => number) {
    const yaw = -Math.atan(d.heading),
      p = d.p
    this.position.set(base[0], base[1], origin - p.s)
    this.rotation.y = yaw
    const contact = (x: number, z: number) =>
      height(p.s + x * sin(yaw) - z * cos(yaw), base[0] + x * cos(yaw) + z * sin(yaw)) - base[1]
    const patch = this.contactPatch.geometry.attributes.position
    for (let i = 0; i < patch.count; i++) patch.setY(i, contact(patch.getX(i), patch.getZ(i)) + 0.006)
    patch.needsUpdate = true
    const h = this.wheels.map((wheel, i) => {
      const { x, z } = wheel.position
      const ground = contact(x, z)
      wheel.position.y = radius + ground
      wheel.rotation.set(
        ((x < 0 ? 1 : -1) * p.distance) / radius,
        (x < 0 ? PI : 0) - (i < 2 ? d.wheelAngle : 0),
        0,
        'YXZ'
      )
      return ground
    })
    this.body.rotation.x = Math.atan((h[0] + h[1] - h[2] - h[3]) / (2 * wheelbase)) + d.pitch
    this.body.rotation.z = Math.atan((h[1] + h[3] - h[0] - h[2]) / (2 * track)) + d.bank
    this.body.position.y = (h[0] + h[1] + h[2] + h[3]) * 0.25 + d.heave
    const speed = 3.15 + p.rain * 2.45
    const cycle = uni.clock.value % ((2 * PI) / speed + (1 - p.rain) ** 3 * 2.65)
    const wipe = p.wipers && p.rain > 0.03 ? 0.5 * (1 - cos(Math.min(2 * PI, cycle * speed))) : 0
    for (const blade of this.blades) blade.rotation.z = -wipe * 1.41
    lamp.emissiveIntensity = p.lights ? 1.8 : 0.015
    red.emissiveIntensity = p.lights ? 0.44 : 0.02
    brake.emissiveIntensity = d.braking ? 2.45 : 0.01
    paint.clearcoatRoughness = 0.19 - 0.14 * p.wet
    this.cloud.visible = p.wet > 0.12 && p.v > 3
    if (!this.cloud.visible) return
    const a = this.cloud.geometry.attributes.position
    ;(this.cloud.material as T.ShaderMaterial).uniforms.amount.value = 0.185 * p.wet * clamp((p.v - 3) / 19)
    for (let i = 0; i < a.count; i++) {
      const side = i % 2 ? 1 : -1,
        t = (uni.clock.value * 2.1 + i * 0.618) % 1
      a.setXYZ(
        i,
        side * (0.775 + t * (0.21 + 0.19 * sin(i * 8))),
        0.06 + t * (1 - t) * (1.13 + 0.65 * cos(i * 9)),
        1.54 + t * p.v * (0.11 + 0.044 * sin(i * 3))
      )
    }
    a.needsUpdate = true
  }
}

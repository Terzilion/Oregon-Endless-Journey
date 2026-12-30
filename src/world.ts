import type { Drive } from './drive'
import { Wagon } from './vehicle'
import { Flight, type Pose } from './freecam'
import * as T from 'three'
import WorkerURL from './worker?worker&inline'
import { Route, L, EDGE, clamp } from './route'
import { poleOffset, type Data, type distant } from './generate'
import { dome, illuminate, ground, street, side, water, uni, rock, tile } from './materials'
import { contact, sampleGrid, step, triangles } from './profile'
import { plantForest } from './forest'
import { model } from './models'
import { talus } from './rocks'
import { roadSign, stopSite } from './stops'

const up = new T.Vector3(0, 1, 0),
  temp = new T.Object3D(),
  color = new T.Color()
const box = new T.BoxGeometry()
const stones = talus()
const wood = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
  map: tile('bark'),
  normalMap: tile('bark-n'),
  normalScale: new T.Vector2(0.29, 0.29),
})
const zinc = new T.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.61,
  roughness: 0.74,
  roughnessMap: tile('zinc-p'),
  metalnessMap: tile('zinc-p'),
  normalMap: tile('zinc-n'),
  normalScale: new T.Vector2(0.14, 0.14),
})
const plastic = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.57 })
const reflect = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.2,
  metalness: 0.19,
  emissive: 0x68411b,
  emissiveIntensity: 0.9,
})
const cable = new T.MeshBasicMaterial({ color: 0x23252a })
const wire = new T.CylinderGeometry(0.5, 0.5, 1, 6, 1, true)
// A small contact patch on the gravel remains visible under diffuse skies,
// even on profiles with the directional shadow map disabled.
const patch = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
const shade = new T.ShaderMaterial({
  depthWrite: false,
  transparent: true,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  vertexShader: `
    varying vec2 st;
    void main(){
      st=uv*2.-1.;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
  fragmentShader: `
    varying vec2 st;
    void main(){
      float occlusion=1.-smoothstep(.1,.98,length(st));
      gl_FragColor=vec4(.02,.018,.016,.68*occlusion);
    }`,
})
export class Batch {
  mesh: T.InstancedMesh
  constructor(parent: T.Object3D, mat: T.Material, count: number, geo: T.BufferGeometry = box) {
    this.mesh = new T.InstancedMesh(geo, mat, Math.max(1, count))
    this.mesh.count = 0
    parent.add(this.mesh)
  }
  put(x: number, y: number, z: number, w: number, h: number, l: number, rot = 0, c?: T.Color) {
    temp.position.set(x, y, z)
    temp.scale.set(w, h, l)
    temp.rotation.set(0, rot, 0)
    temp.updateMatrix()
    if (c) this.mesh.setColorAt(this.mesh.count, c)
    this.mesh.setMatrixAt(this.mesh.count++, temp.matrix)
  }
  line(a: T.Vector3, b: T.Vector3, w: number) {
    temp.position.lerpVectors(a, b, 0.5)
    temp.scale.set(w, a.distanceTo(b), w)
    const axis = new T.Vector3().subVectors(b, a).normalize()
    // Keep the W beam upright through bends. Its local Y is the span.
    if (this.mesh.geometry.name === 'rail') {
      const across = new T.Vector3().crossVectors(axis, up).normalize()
      temp.quaternion.setFromRotationMatrix(
        new T.Matrix4().makeBasis(across, axis, across.clone().cross(axis))
      )
    } else temp.quaternion.setFromUnitVectors(up, axis)
    temp.updateMatrix()
    this.mesh.setMatrixAt(this.mesh.count++, temp.matrix)
  }
}
const concrete = new T.MeshStandardMaterial({
  color: 0x9a9285,
  roughness: 0.92,
  normalMap: tile('gravel-n'),
  normalScale: new T.Vector2(0.11, 0.11),
})
const bridgeSteel = new T.MeshStandardMaterial({
  color: 0x959893,
  roughness: 0.48,
  metalness: 0.59,
  roughnessMap: tile('zinc-p'),
})
const pier = new T.CylinderGeometry(0.42, 0.52, 1, 14)
function bridge(chunk: Chunk, route: Route, start: number) {
  // Up to 25 two-metre bays including ramps. Each has five concrete
  // members, at most one crosshead and six rail members.
  const bays = Math.ceil(50 / step)
  const slab = new Batch(chunk, concrete, 6 * bays)
  const columns = new Batch(chunk, concrete, 12, pier)
  const rails = new Batch(chunk, bridgeSteel, 6 * bays)
  for (let i = 0; i < L; i += step) {
    const s = start + i,
      f = route.near(s)
    if (f.kind !== 'ford' || Math.abs(s + 1 - f.d) >= 25) continue
    const u = f.side * 16
    const point = (ds: number, offset: number, y: number) =>
      new T.Vector3(route.x(s + ds) + u + offset, route.y(s + ds) + y, -i - ds)
    // The deck sections are sheared in X like the road grid. Do not rotate
    // them about their centres, which opens wedges on the outside of curves.
    const span = (batch: Batch, offset: number, y: number, w: number, h: number) => {
      const a = point(0, offset, y),
        b = point(step, offset, y)
      const m = new T.Matrix4().makeBasis(new T.Vector3(w, 0, 0), new T.Vector3(0, h, 0), a.clone().sub(b))
      m.setPosition(a.lerp(b, 0.5))
      batch.mesh.setMatrixAt(batch.mesh.count++, m)
    }
    span(slab, 0, 1.15, 4.9, 0.288)
    for (const dir of [-1, 1]) {
      span(slab, dir * 1.52, 0.81, 0.38, 0.43)
      span(slab, dir * 2.39, 1.36, 0.18, 0.27)
      span(rails, dir * 2.39, 2.13, 0.098, 0.104)
      span(rails, dir * 2.39, 1.83, 0.07, 0.092)
      const post = point(0, dir * 2.39, 1.8)
      rails.put(post.x, post.y, post.z, 0.095, 0.72, 0.095)
      if (s % 12 === 0) {
        const c = point(0, dir * 1.5, -1.11)
        columns.put(c.x, c.y, c.z, 1, 3.35, 1)
      }
    }
    if (s % 12 === 0) {
      const cross = point(0, 0, 0.39)
      slab.put(cross.x, cross.y, cross.z, 4.32, 0.44, 1.15)
    }
  }
  slab.mesh.castShadow = columns.mesh.castShadow = rails.mesh.castShadow = true
}

function strip(
  points: Float32Array,
  width: number,
  material: T.Material | T.Material[],
  parent: T.Object3D,
  deck?: Float32Array
) {
  const g = new T.BufferGeometry(),
    buf = new T.InterleavedBuffer(points, 5)
  g.setAttribute('position', new T.InterleavedBufferAttribute(buf, 3, 0))
  g.setAttribute('uv', new T.InterleavedBufferAttribute(buf, 2, 3))
  if (width) {
    const groups = triangles(points, width, Array.isArray(material))
    if (deck) {
      const elevated: number[] = [],
        atGrade: number[] = []
      const faces = groups[2]
      for (let j = 0; j < faces.length; j += 3) {
        const tri = faces.slice(j, j + 3)
        if (tri.some((i) => points[i * 5 + 1] !== deck[i * 5 + 1])) {
          groups[0].push(...tri)
          for (const i of tri) elevated.push(...deck.subarray(i * 5, i * 5 + 5))
        } else atGrade.push(...tri)
      }
      groups[2] = atGrade
      if (elevated.length) strip(new Float32Array(elevated), 0, side, parent)
    }
    const indices: number[] = []
    for (const [index, faces] of groups.entries()) {
      if (faces.length && Array.isArray(material)) g.addGroup(indices.length, faces.length, index)
      for (const vertex of faces) indices.push(vertex)
    }
    g.setIndex(indices)
  }
  if (material !== water) g.computeVertexNormals()
  const mesh = new T.Mesh(g, material)
  parent.add(mesh)
  mesh.receiveShadow = true
  return mesh
}
export class Chunk extends T.Group {
  mid = new T.Group()
  near = new T.Group()
  mirrors: T.Mesh[] = []
  grid?: Float32Array
  idNum = 0
  density = 0
  extras: ((s: number, flood: boolean) => void)[] = []
  disposeActions: (() => void)[] = []
  build(data: Data, route: Route) {
    this.idNum = data.id
    this.add(this.mid, this.near)
    this.grid = data.ground
    const terrain = strip(
      data.bed ?? data.ground,
      data.width,
      [ground, street, side],
      this,
      data.bed ? data.ground : undefined
    )
    terrain.geometry.setAttribute('cover', new T.BufferAttribute(data.cover, 1))
    if (data.water.length) this.mirrors.push(strip(data.water, 0, water, this))
    if (data.bed) bridge(this, route, data.id * L)
    plantForest(this, data, route)
    for (let i = 0; i < stones.length; i++) {
      const list = data.rocks.filter((v) => Math.floor(v[4] * stones.length) === i)
      if (!list.length) continue
      const batch = new Batch(this.mid, rock, list.length, stones[i])
      batch.mesh.castShadow = batch.mesh.receiveShadow = true
      for (const [x, y, z, h, a, b] of list)
        batch.put(x, y, z, h * 0.91, h * (0.82 + b * 0.7), h, b * 6.28, color.setScalar(0.71 + 0.34 * a))
    }
    const markers = new Batch(this.mid, plastic, data.posts.length, model('marker'))
    const cats = new Batch(this.mid, reflect, data.posts.length, model('lens'))
    const sticks = new Batch(this, wood, data.poles.length, model('cedar'))
    const insulators = new Batch(this.mid, zinc, data.poles.length, model('hardware'))
    const feet = new Batch(this.near, shade, data.posts.length + data.poles.length + L / 2, patch)
    const wires = new Batch(this.mid, cable, data.poles.length * 24, wire)
    markers.mesh.castShadow = sticks.mesh.castShadow = true
    for (const [x, foot, z, , side] of data.posts) {
      const s = data.id * L - z,
        yaw = -Math.atan(route.slope(s)) - 0.08 * side
      const h = 0.96 + 0.045 * Math.sin(s * 3.13)
      feet.put(x, foot + 0.007, z, 0.49, 1, 0.43, yaw)
      markers.put(x, foot, z, 1, h, 1, yaw, color.setScalar(0.91 + 0.085 * Math.cos(s + side)))
      cats.put(x, foot, z, 1, h, 1, yaw, color.setHex(side > 0 ? 0xfffcf5 : 0xffba39))
    }
    const start = data.id * L
    for (const [x, y, z, , s] of data.poles) {
      sticks.put(x, y, z, 1, 1, 1, 0, color.setScalar(0.78 + 0.18 * Math.cos(s * 0.23)))
      feet.put(x, y + 0.008, z, 0.95, 1, 0.93)
      insulators.put(x, y, z, 1, 1, 1)
      const offset = poleOffset(route, s + 48)
      const { x: end, y: ey } = contact(route, s + 48, offset)
      for (const k of [-1.47, 0, 1.47]) {
        const saddle = k === 0 ? 8.91 : 8.5
        let a = new T.Vector3(x + k, y + saddle, z)
        for (let i = 1; i <= 8; i++) {
          const t = i / 8,
            b = new T.Vector3(
              x + (end - x) * t + k,
              y + (ey - y) * t + saddle - 3.7 * t * (1 - t),
              z - t * 48
            )
          wires.line(a, b, 0.032)
          a = b
        }
      }
    }
    // Test the same profile across chunk borders so continuous rails never
    // receive a cap at a streaming seam.
    const needsRail = (s: number) => {
      const f = route.near(s)
      return route.basin(s, -23 * f.side, f) > 0.04 || route.basin(s, -44 * f.side, f) > 0.2
    }
    let rail: Batch | undefined, support: Batch | undefined, ends: Batch | undefined
    let previous = needsRail(start - 4),
      current = needsRail(start)
    for (let i = 0; i < L; i += 4) {
      const s = start + i,
        next = needsRail(s + 4)
      if (current) {
        const { side } = route.near(s)
        const point = (a: number) =>
          new T.Vector3(route.x(s + a) - side * 4.77, route.height(s + a, -side * 4.77) + 0.73, -i - a)
        const a = point(0),
          b = point(4)
        rail ??= new Batch(this.mid, zinc, L / 4, model('rail'))
        support ??= new Batch(this.mid, zinc, L / 2, model('support'))
        rail.line(a, b, 1)
        const anchor = (p: T.Vector3, ds: number, end: boolean) => {
          const yaw = -Math.atan(route.slope(s + ds))
          support!.put(p.x - 0.113 * side, p.y, p.z, 1, 1, 1, yaw)
          feet.put(p.x - 0.113 * side, p.y - 0.727, p.z, 0.63, 1, 0.52, yaw)
          if (end) {
            ends ??= new Batch(this.mid, plastic, L / 2, model('terminal'))
            ends.put(p.x, p.y, p.z, 1, 1, 1, yaw + (ds ? Math.PI : 0))
          }
        }
        anchor(a, 0, !previous)
        if (!next) anchor(b, 4, true)
      }
      previous = current
      current = next
    }
    for (const f of data.stops) stopSite(this, route, f)
    if (data.id % 2 === 0 && Math.abs(route.near(start + 62).d - start - 62) > 175)
      roadSign(this, route, start + 62)
    this.traverse((m) => {
      if (m instanceof T.InstancedMesh) {
        if (m.count > m.instanceMatrix.count)
          throw new RangeError('Instance buffer overflow in chunk ' + data.id)
        m.computeBoundingSphere()
      }
    })
    return this
  }
  recycle() {
    this.grid = undefined
    this.removeFromParent()
    this.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose()
      else if (o instanceof T.Mesh && o.geometry.userData.shared !== true) o.geometry.dispose()
    })
    for (const fn of this.disposeActions) fn()
    this.disposeActions.length = this.extras.length = this.mirrors.length = 0
    this.clear()
    this.near.clear()
    this.mid.clear()
  }
}
export type Quality = {
  range: number
  density: number
  reflections: number
  shadows: number
  scale: number
  detail: number
  adaptive: boolean
  mirrors: boolean
}
export class World {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(61, 1, 0.085, 6800)
  renderer: T.WebGLRenderer
  fog = new T.FogExp2(0xa6bac2, 0.008)
  sun = new T.DirectionalLight(0xffe4bc, 1.4)
  amb = new T.HemisphereLight(0xdaebff, 0x80654e, 1.32)
  active = new Map<number, Chunk>()
  pool: Chunk[] = []
  pending = new Set<number>()
  ready: Data[] = []
  ranges = new Map<number, T.Mesh>()
  distantPending = new Set<number>()
  ridges: ReturnType<typeof distant>[] = []
  worker = new WorkerURL()
  epoch = 0
  origin = 0
  factor = 1
  frames = 0
  elapsed = 0
  mirror = new T.PerspectiveCamera()
  private plane = new T.Plane()
  private normal = new T.Vector3()
  private direction = new T.Vector3()
  private clip = new T.Vector4()
  private corner = new T.Vector4()
  rear = new T.PerspectiveCamera(26, 3.5, 0.15, 485)
  private rearHidden: T.Group[] = []
  fov = 64
  target = new T.WebGLRenderTarget(1, 1)
  route: Route
  q: Quality
  constructor(canvas: HTMLCanvasElement, route: Route, q: Quality) {
    this.route = route
    this.q = q
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    }))
    r.info.autoReset = false
    this.scene.fog = this.fog
    illuminate(this.scene)
    r.shadowMap.autoUpdate = false
    this.scene.add(dome, this.sun, this.sun.target, this.amb)
    this.sun.shadow.camera.left = this.sun.shadow.camera.bottom = -40
    this.sun.shadow.camera.right = this.sun.shadow.camera.top = 40
    this.sun.shadow.camera.far = 190
    this.sun.shadow.normalBias = 0.035
    r.shadowMap.type = T.PCFSoftShadowMap
    this.worker.onmessage = ({ data }) => {
      if (data.epoch !== this.epoch) return
      if (data.far) this.ridges.push(data.data)
      else this.ready.push(data.data)
    }
    this.worker.onerror = (e) => {
      throw Error('World generation failed ' + e.message)
    }
    this.configure(route, q)
    window.addEventListener('resize', () => this.resize())
  }
  resize() {
    const w = innerWidth,
      h = innerHeight
    this.camera.aspect = w / h
    this.camera.fov = this.fly
      ? this.fov
      : clamp(this.fov * (this.chase ? 0.76 : 1) * Math.max(1, 1.58 / this.camera.aspect), 48, 96)
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio) * this.q.scale * this.factor)
    this.renderer.setSize(w, h)
    const factor = [0, 0.22, 0.44, 0.72][this.q.reflections]
    this.target.setSize(Math.max(1, Math.floor(w * factor)), Math.max(1, Math.floor(h * factor)))
  }
  configure(route: Route, q: Quality) {
    const old = this.q
    const newRoute = route !== this.route
    this.q = { ...q, range: Math.ceil(q.range) }
    this.route = route
    // Keep the live view during quality changes. Replace changed stands only
    // when the worker delivers a complete chunk of the new density.
    if (newRoute || old.density !== q.density) {
      this.epoch++
      this.pending.clear()
      this.ready = []
      this.ridges = []
      this.distantPending.clear()
    }
    if (newRoute) {
      for (const id of this.ranges.keys()) this.dropRange(id)
      for (const i of this.active.keys()) this.release(i)
    }
    uni.detail.value = q.detail
    uni.horizon.value = (q.range + 5) * L
    this.renderer.shadowMap.enabled = this.sun.castShadow = q.shadows > 0
    if (old.shadows !== q.shadows) {
      this.sun.shadow.map?.dispose()
      this.sun.shadow.map = null
    }
    this.sun.shadow.mapSize.setScalar([256, 512, 1024, 2048][q.shadows])
    uni.reflectQ.value = q.reflections
    uni.farLimit.value = q.range * L * 0.94
    if (old.scale !== q.scale || old.adaptive !== q.adaptive) {
      this.factor = 1
      this.elapsed = this.frames = 0
    }
    if (
      old.scale !== q.scale ||
      old.adaptive !== q.adaptive ||
      old.reflections !== q.reflections ||
      old === q
    )
      this.resize()
  }
  dropRange(id: number) {
    const m = this.ranges.get(id)!
    m.removeFromParent()
    m.geometry.dispose()
    this.ranges.delete(id)
  }
  release(i: number) {
    const c = this.active.get(i)!
    c.recycle()
    this.pool.push(c)
    this.active.delete(i)
  }
  fly: Pose | null = null
  flight = new Flight()
  chase = false
  chaseYaw = 0
  chasePitch = 0.22
  private wagon?: Wagon
  private aim = new T.Vector3()
  toggleFly() {
    this.flight.stop()
    const { position: p, rotation: r } = this.camera
    this.fly = this.fly ? null : { x: p.x, y: p.y, s: this.origin - p.z, yaw: r.y, pitch: r.x }
  }
  stream(s: number) {
    const t = performance.now(),
      center = Math.floor(s / L)
    const behind = this.fly ? this.q.range : 2
    const inRange = (i: number) => i >= center - behind && i <= center + this.q.range
    for (const i of this.active.keys()) if (!inRange(i)) this.release(i)
    const order = [center]
    for (let d = 1; d <= Math.max(behind, this.q.range); d++) {
      if (d <= this.q.range) order.push(center + d)
      if (d <= behind) order.push(center - d)
    }
    for (const id of order) {
      if (this.pending.size >= 5) break
      if (this.active.get(id)?.density !== this.q.density && !this.pending.has(id)) {
        this.pending.add(id)
        this.worker.postMessage({ seed: this.route.seed, id, density: this.q.density, epoch: this.epoch })
      }
    }
    const last = center + this.q.range
    for (const id of this.ranges.keys())
      if (id < center || id > last + 6 || this.active.has(id)) this.dropRange(id)
    for (let id = last + 1; id <= last + 6; id++) {
      if (!this.ranges.has(id) && !this.distantPending.has(id)) {
        this.distantPending.add(id)
        this.worker.postMessage({ seed: this.route.seed, id, epoch: this.epoch, far: true })
      }
    }
    if (!this.ready.length && this.ridges.length) {
      const data = this.ridges.shift()!
      this.distantPending.delete(data.id)
      if (data.id > last && data.id <= last + 6) {
        const mesh = strip(data.bed ?? data.ground, data.width, ground, this.scene)
        mesh.geometry.setAttribute(
          'cover',
          new T.BufferAttribute(new Float32Array(data.ground.length / 5).fill(1), 1)
        )
        this.ranges.set(data.id, mesh)
      }
    }
    // Process at most one complete chunk, even when the worker is ahead.
    while (this.ready.length && performance.now() - t < 3.2) {
      const data = this.ready.shift()!
      this.pending.delete(data.id)
      if (!inRange(data.id)) continue
      const chunk = (this.pool.pop() ?? new Chunk()).build(data, this.route)
      chunk.density = this.q.density
      if (this.active.has(data.id)) this.release(data.id)
      if (this.ranges.has(data.id)) this.dropRange(data.id)
      this.active.set(data.id, chunk)
      this.scene.add(chunk)
      break
    }
    this.origin = center * L
    uni.phaseZ.value = this.origin % 9216
    for (const [id, mesh] of this.ranges) mesh.position.z = this.origin - id * L
    for (const [i, c] of this.active) {
      c.position.z = this.origin - i * L
      const d = Math.max(0, i * L - s, s - (i + 1) * L)
      c.near.visible = d < 85
      c.mid.visible = d < 215
      for (const tick of c.extras) tick(s, uni.pond.value > 0.72)
    }
    return this.active.has(center) && this.active.has(center + 1) && this.active.has(center - 1)
  }
  rearView(target: T.WebGLRenderTarget, slope: number) {
    const { rear, renderer: r, scene } = this
    rear.position.copy(this.camera.position)
    rear.rotation.set(-0.057 - Math.asin(uni.ahead.value.y), Math.PI - Math.atan(slope), 0, 'YXZ')
    const prev = uni.reflectQ.value
    uni.reflectQ.value = 0
    // Fine branches and ground cover are subpixel in the mirror.
    uni.mirrorPass.value = -1
    for (const chunk of this.active.values())
      if (chunk.near.visible) {
        this.rearHidden.push(chunk.near)
        chunk.near.visible = false
      }
    for (const mesh of this.ranges.values()) mesh.visible = false
    r.setRenderTarget(target)
    r.render(scene, rear)
    r.setRenderTarget(null)
    for (const group of this.rearHidden) group.visible = true
    this.rearHidden.length = 0
    uni.mirrorPass.value = 0
    for (const mesh of this.ranges.values()) mesh.visible = true
    uni.reflectQ.value = prev
  }
  surface(s: number, u: number) {
    const id = Math.floor(s / L),
      along = (s - id * L) / step
    const grid = this.active.get(id)?.grid
    return grid ? sampleGrid(grid, Math.floor(along), along % 1, u) : contact(this.route, s, u)
  }
  private heightAt(s: number, x: number) {
    const center = this.surface(s, 0)
    return this.surface(s, x - center.x).y
  }
  render(
    s: number,
    u: number,
    slope: number,
    tilt: number,
    eye: T.PerspectiveCamera,
    dt: number,
    drive?: Drive
  ) {
    const { camera: cam, renderer: r, scene, route, mirror } = this
    const focus = this.fly?.s ?? s
    const base = this.surface(focus, this.fly ? 0 : u)
    const y = base.y
    const du = this.fly ? 0 : slope - route.slope(s)
    const grade =
      (this.surface(focus + 2, this.fly ? 0 : u + 2 * du).y -
        this.surface(focus - 2, this.fly ? 0 : u - 2 * du).y) /
      4
    const exterior = this.chase || !!this.fly
    const car = this.fly && Math.abs(focus - s) < 110 ? this.surface(s, u) : base
    const yaw = -Math.atan(slope)
    if (this.wagon) this.wagon.visible = false
    if (
      exterior &&
      drive &&
      Math.abs(focus - s) < 110 &&
      (!this.fly || Math.hypot(this.fly.x - car.x, this.fly.y - car.y - 0.8, focus - s) > 1.65)
    ) {
      if (!this.wagon) {
        this.wagon = new Wagon()
        scene.add(this.wagon)
      }
      this.wagon.visible = true
      this.wagon.update(drive, this.origin, [car.x, car.y, this.origin - s], (at, x) => this.heightAt(at, x))
    }
    cam.position.set(base.x, y + 1.258 + (drive?.heave ?? 0), this.origin - s)
    cam.rotation.set(Math.atan(grade / Math.hypot(1, slope)) + (drive?.pitch ?? 0), yaw, tilt, 'YXZ')
    cam.translateX(-0.36).translateX(eye.position.x).translateY(eye.position.y).translateZ(eye.position.z)
    cam.quaternion.multiply(eye.quaternion)
    if (this.fly) {
      const f = this.fly
      cam.position.set(f.x, f.y, this.origin - f.s)
      cam.rotation.set(f.pitch, f.yaw, 0, 'YXZ')
    } else if (this.chase) {
      const angle = yaw + this.chaseYaw
      const range = 6.9 * Math.cos(this.chasePitch)
      const x = base.x + range * Math.sin(angle),
        z = range * Math.cos(angle)
      const height = Math.max(
        this.heightAt(s - z, x) + 0.63,
        y + 1.12 + 6.9 * Math.sin(this.chasePitch) - grade * z
      )
      cam.position.set(x, height, this.origin - s + z)
      cam.lookAt(
        this.aim.set(base.x - Math.sin(angle) * 0.8, y + 1.07, this.origin - s - Math.cos(angle) * 0.8)
      )
    }
    cam.updateMatrixWorld()
    dome.position.copy(cam.position)
    uni.head.value.copy(cam.position)
    if (Math.abs(focus - s) > 100) uni.lightOn.value = 0
    uni.lamps.value.set(car.x, car.y + 0.71, this.origin - s)
    uni.ahead.value.set(slope, this.fly ? (route.y(s + 2) - route.y(s - 2)) / 4 : grade, -1).normalize()
    this.fog.color.setRGB(uni.mist.value.x, uni.mist.value.y, uni.mist.value.z, T.SRGBColorSpace)
    this.fog.density = uni.haze.value * 0.84
    this.scene.environmentIntensity = 0.028 + 0.192 * uni.daylight.value ** 2
    this.amb.intensity = uni.daylight.value ** 2 * 1.63 + 0.105
    this.sun.intensity = (1 - 0.81 * uni.cloud.value) * uni.daylight.value * 2.15
    this.sun.target.position.copy(cam.position).addScaledVector(uni.ahead.value, 21)
    this.sun.position.copy(this.sun.target.position).addScaledVector(uni.sunlight.value, 88)
    r.shadowMap.needsUpdate = this.q.shadows > 0
    r.info.reset()
    if (this.q.reflections > 0) {
      // Fit a tangent plane at the camera's station. The route shears
      // along X, so subtract the crossfall component from the grade.
      const lateral = cam.position.x - base.x
      const { inner, outer } = route.bounds(focus, Math.sign(lateral))
      const onTurnout = Math.abs(lateral) > (EDGE + inner) / 2 && outer - inner > 1
      const offset = !this.fly
        ? u
        : onTurnout
          ? Math.sign(lateral) * clamp(Math.abs(lateral), inner + 0.5, outer - 0.5)
          : clamp(lateral, -EDGE + 0.5, EDGE - 0.5)
      const here = this.surface(focus, offset)
      const cross = this.surface(focus, offset + 0.5).y - this.surface(focus, offset - 0.5).y
      const longitudinal = (this.surface(focus + 3, offset).y - this.surface(focus - 3, offset).y) / 6
      const n = this.normal.set(-cross, 1, longitudinal - cross * route.slope(focus)).normalize()
      // Share a single planar pass. From the bank, fit it to the lake or
      // creek instead of projecting a sloping section of highway onto water.
      const f = route.near(focus)
      const river = f.kind === 'ford'
      const eyeSide = lateral * f.side
      const waterView =
        this.fly &&
        Math.abs(focus - f.d) < 183 &&
        ((eyeSide < -5.3 && (river || f.kind === 'rest')) ||
          (river && eyeSide > 5.3 && Math.abs(focus - f.d) < 25 && cam.position.y < route.y(focus) + 1.2))
      const anchor = this.direction.set(here.x, here.y, this.origin - focus)
      if (waterView) {
        const level = route.y(river ? focus : f.d) - 1.12
        n.set(0, 1, river ? (route.y(focus + 1) - route.y(focus - 1)) / 2 : 0).normalize()
        anchor.y = level
      }
      const plane = this.plane.setFromNormalAndCoplanarPoint(n, anchor)
      uni.refPlane.value.set(n.x, n.y, n.z, plane.constant)
      mirror.copy(cam)
      mirror.position.addScaledVector(n, -2 * plane.distanceToPoint(cam.position))
      mirror.up.set(0, 1, 0).applyQuaternion(cam.quaternion).reflect(n).negate()
      mirror.lookAt(cam.getWorldDirection(this.direction).reflect(n).add(mirror.position))
      mirror.updateMatrixWorld()
      uni.matrixRef.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      // Oblique near plane rejects geometry under the road in every material.
      plane.applyMatrix4(mirror.matrixWorldInverse)
      const clip = this.clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
      const corner = this.corner
        .set(Math.sign(clip.x), Math.sign(clip.y), 1, 1)
        .applyMatrix4(mirror.projectionMatrixInverse)
      const scale = clip.dot(corner)
      if (scale > 0.001 && clip.w < 0) {
        clip.multiplyScalar(2 / scale)
        const e = mirror.projectionMatrix.elements
        e[2] = clip.x
        e[6] = clip.y
        e[10] = clip.z + 1
        e[14] = clip.w
        mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
      }
      for (const c of this.active.values()) for (const m of c.mirrors) m.visible = false
      street.visible = side.visible = false
      uni.mirrorPass.value = 1
      for (const mesh of this.ranges.values()) mesh.visible = false
      r.setRenderTarget(this.target)
      r.render(scene, mirror)
      r.setRenderTarget(null)
      for (const mesh of this.ranges.values()) mesh.visible = true
      uni.mirrorPass.value = 0
      street.visible = side.visible = true
      uni.reflection.value = this.target.texture
      for (const c of this.active.values()) for (const m of c.mirrors) m.visible = true
    }
    r.render(scene, cam)
    // Exclude the first shader compilation and background-tab pauses from adaptation.
    if (this.q.adaptive && dt > 0 && dt < 0.5) {
      this.frames++
      this.elapsed += dt
    }
    if (this.elapsed > 2) {
      const fps = this.frames / this.elapsed
      const f = clamp(this.factor + (fps < 47 ? -0.09 : fps > 58 ? 0.035 : 0), 0.57, 1)
      if (f !== this.factor) {
        this.factor = f
        this.resize()
      }
      this.frames = this.elapsed = 0
    }
  }
}

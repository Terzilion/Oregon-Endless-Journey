import { forecourts } from './forecourts'
import * as T from 'three'
import WorkerURL from './worker?worker&inline'
import { Route, L, clamp } from './route'
import { poleOffset, type Data, type distant } from './generate'
import { dome, illuminate, ground, street, side, water, uni, rock, tile } from './materials'
import { plantForest } from './forest'
import { model } from './models'
import { wagon, runningLights } from './wagon'
import { talus } from './rocks'
import { buildBridge } from './bridge'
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
    temp.quaternion.setFromUnitVectors(up, new T.Vector3().subVectors(b, a).normalize())
    temp.updateMatrix()
    this.mesh.setMatrixAt(this.mesh.count++, temp.matrix)
  }
}
function strip(points: Float32Array, width: number, material: T.Material, parent: T.Object3D) {
  const g = new T.BufferGeometry(),
    buf = new T.InterleavedBuffer(points, 5),
    indices = []
  g.setAttribute('position', new T.InterleavedBufferAttribute(buf, 3, 0))
  g.setAttribute('uv', new T.InterleavedBufferAttribute(buf, 2, 3))
  for (let i = width; i < points.length / 5; i++)
    if (i % width !== 0 && (material !== water || i % 4 === 3)) {
      indices.push(i - width - 1, i - width, i - 1, i, i - 1, i - width)
    }
  g.setIndex(indices)
  if (material === ground) g.computeVertexNormals()
  const mesh = new T.Mesh(g, material)
  parent.add(mesh)
  mesh.receiveShadow = true
  return mesh
}
export class Chunk extends T.Group {
  mid = new T.Group()
  near = new T.Group()
  mirrors: T.Mesh[] = []
  idNum = 0
  solids: { x: number; s: number; radius: number }[] = []
  density = 0
  extras: ((s: number, flood: boolean) => void)[] = []
  disposeActions: (() => void)[] = []
  build(data: Data, route: Route) {
    this.idNum = data.id
    this.add(this.mid, this.near)
    const terrain = strip(data.ground, data.width, ground, this)
    terrain.geometry.setAttribute('cover', new T.BufferAttribute(data.cover, 1))
    this.mirrors.push(
      strip(data.street, 3, street, this),
      strip(data.side, 3, side, this)
    )
    if (data.water.length) this.mirrors.push(strip(data.water, 2, water, this))
    buildBridge(this, route)
    plantForest(this, data, route)
    // Keep collision proxies only for solid objects in the streamed chunks.
    for (const [x, , z, h] of data.trees)
      this.solids.push({ x, s: data.id * L - z, radius: 0.8 + h * 0.011 })
    for (const [x, , z, h] of data.rocks)
      if (h > 0.54) this.solids.push({ x, s: data.id * L - z, radius: 0.75 + h * 0.53 })
    for (const [x, , , , s] of data.poles) this.solids.push({ x, s, radius: 1 })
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
    const feet = new Batch(this.near, shade, data.posts.length + data.poles.length, patch)
    const wires = new Batch(this.mid, cable, data.poles.length * 24, wire)
    markers.mesh.castShadow = sticks.mesh.castShadow = true
    for (const [x, , z, , side] of data.posts) {
      const s = data.id * L - z,
        yaw = -Math.atan(route.slope(s)) - 0.08 * side
      const h = 0.96 + 0.045 * Math.sin(s * 3.13)
      const foot = route.height(s, side * 5) - 0.065
      feet.put(x, foot + 0.007, z, 0.49, 1, 0.43, yaw)
      markers.put(x, foot, z, 1, h, 1, yaw, color.setScalar(0.91 + 0.085 * Math.cos(s + side)))
      cats.put(x, foot, z, 1, h, 1, yaw, color.setHex(side > 0 ? 0xfffcf5 : 0xffba39))
    }
    const start = data.id * L
    for (const [x, y, z, , s] of data.poles) {
      sticks.put(x, y, z, 1, 1, 1, 0, color.setScalar(0.78 + 0.18 * Math.cos(s * 0.23)))
      feet.put(x, y - 0.05, z, 0.95, 1, 0.93)
      insulators.put(x, y, z, 1, 1, 1)
      for (const k of [-1.47, 0, 1.47]) {
        let run = 48
        while (route.onDeck(s + run)) run += 48
        const offset = poleOffset(route, s + run)
        const end = route.x(s + run) + offset,
          ey = route.height(s + run, offset)
        const saddle = k === 0 ? 8.91 : 8.5
        let a = new T.Vector3(x + k, y + saddle, z)
        for (let i = 1; i <= 8; i++) {
          const t = i / 8,
            b = new T.Vector3(
              x + (end - x) * t + k,
              y + (ey - y) * t + saddle - 3.7 * t * (1 - t),
              z - t * run
            )
          wires.line(a, b, 0.032)
          a = b
        }
      }
    }
    // Test the same profile across chunk borders so continuous rails never
    // receive a cap at a streaming seam.
    let rail: Batch | undefined, support: Batch | undefined, ends: Batch | undefined
    let previous = route.hasRail(start - 4),
      current = route.hasRail(start)
    for (let i = 0; i < L; i += 4) {
      const s = start + i,
        next = route.hasRail(s + 4)
      if (current) {
        const { side } = route.near(s)
        const point = (a: number) =>
          new T.Vector3(route.x(s + a) - side * 4.77, route.y(s + a) + 0.73, -i - a)
        const a = point(0),
          b = point(4)
        rail ??= new Batch(this.mid, zinc, L / 4, model('rail'))
        support ??= new Batch(this.mid, zinc, L / 2, model('support'))
        rail.line(a, b, 1)
        const anchor = (p: T.Vector3, ds: number, end: boolean) => {
          const yaw = -Math.atan(route.slope(s + ds))
          support!.put(p.x - 0.113 * side, p.y, p.z, 1, 1, 1, yaw)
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
    if (data.id % 2 === 0 && !route.crossing(start + 62) && Math.abs(route.near(start + 62).d - start - 62) > 175)
      roadSign(this, route, start + 62)
    this.traverse((m) => {
      if (m instanceof T.InstancedMesh) m.computeBoundingSphere()
    })
    return this
  }
  recycle() {
    this.removeFromParent()
    this.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose()
      else if (o instanceof T.Mesh && o.geometry.userData.shared !== true) o.geometry.dispose()
    })
    for (const fn of this.disposeActions) fn()
    this.disposeActions.length = this.extras.length = this.mirrors.length = 0
    this.solids.length = 0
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
    this.vehicle.add(this.lamps)
    this.scene.add(this.vehicle, dome, this.sun, this.sun.target, this.amb)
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
    this.camera.fov = clamp(this.fov * Math.max(1, 1.58 / this.camera.aspect), 48, 96)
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
  fly: { x: number; y: number; s: number; yaw: number; pitch: number } | null = null
  private vehicle = wagon()
  private lamps = runningLights()
  flySpeed = 17
  toggleFly(heading: number) {
    if (this.fly) {
      this.fly = null
      return
    }
    const p = this.camera.position
    const dx = Math.sin(heading), ds = Math.cos(heading)
    this.fly = {
      x: p.x - 6.3 * dx - 2.1 * ds, y: p.y + 1.44,
      s: this.origin - p.z - 6.3 * ds + 2.1 * dx,
      yaw: -heading - 0.34, pitch: -0.245,
    }
  }
  moveFly(keys: Set<string>, dt: number) {
    const f = this.fly!
    const speed =
      dt *
      (keys.has('ShiftLeft') || keys.has('ShiftRight') ? Math.min(510, this.flySpeed * 30) : this.flySpeed)
    const axis = (a: string, b: string) => Number(keys.has('Key' + a)) - Number(keys.has('Key' + b))
    const forward = axis('W', 'S'),
      side = axis('D', 'A'),
      flat = forward * Math.cos(f.pitch),
      vertical = axis('E', 'Q') + forward * Math.sin(f.pitch),
      step = speed / Math.max(1, Math.hypot(flat, side, vertical))
    f.x += step * (side * Math.cos(f.yaw) - flat * Math.sin(f.yaw))
    f.s += step * (flat * Math.cos(f.yaw) + side * Math.sin(f.yaw))
    f.y += step * vertical
  }
  stream(s: number) {
    const t = performance.now(),
      center = Math.floor(s / L)
    const behind = this.fly || uni.ahead.value.z > -0.35 ? this.q.range : 2
    const inRange = (i: number) => i >= center - behind && i <= center + this.q.range
    for (const i of this.active.keys()) if (!inRange(i)) this.release(i)
    for (const id of [
      center,
      center + 1,
      center - 1,
      ...Array.from({ length: behind - 1 }, (_, i) => center - 2 - i),
      ...Array.from({ length: this.q.range - 1 }, (_, i) => i + 2 + center),
    ]) {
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
        const mesh = strip(data.ground, data.width, ground, this.scene)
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
    const site = this.route.near(s)
    uni.siteKind.value = site.kind === 'fuel' ? 1 : site.kind === 'coffee' ? 2 : 0
    if (site.kind === 'fuel') {
      const [x, z] = forecourts[site.brand].pumps[3]
      uni.secondIsland.value.set(x, z)
    }
    if (uni.siteKind.value) {
      const yaw = -Math.atan(this.route.slope(site.d))
      uni.sitePose.value.set(this.route.x(site.d) + 9.6, this.origin - site.d, Math.cos(yaw), -Math.sin(yaw))
    }
    for (const [id, mesh] of this.ranges) mesh.position.z = this.origin - id * L
    for (const [i, c] of this.active) {
      c.position.z = this.origin - i * L
      const d = Math.max(0, i * L - s, s - (i + 1) * L)
      c.near.visible = d < 85
      c.mid.visible = d < 215
      for (const tick of c.extras) tick(s, uni.pond.value > 0.72)
    }
    return this.active.has(center) && this.active.has(center + (uni.ahead.value.z > 0 ? -1 : 1))
  }
  blocked(x: number, s: number) {
    // Road signs and houses can be attached to a neighbouring stop chunk.
    for (let id = Math.floor((s - 84) / L); id <= Math.floor((s + 159) / L); id++) {
      const chunk = this.active.get(id)
      if (!chunk) continue
      for (const item of chunk.solids) {
        if (Math.abs(item.s - s) < item.radius && (item.x - x) ** 2 + (item.s - s) ** 2 < item.radius ** 2)
          return true
      }
    }
    return false
  }
  rearView(target: T.WebGLRenderTarget, heading: number) {
    const { rear, renderer: r, scene } = this
    rear.position.copy(this.camera.position)
    rear.rotation.set(-0.057 - Math.asin(uni.ahead.value.y), Math.PI - heading, 0, 'YXZ')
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
  render(s: number, u: number, heading: number, tilt: number, eye: T.PerspectiveCamera, dt: number) {
    const { camera: cam, renderer: r, scene, route, mirror } = this
    const dx = Math.sin(heading), ds = Math.cos(heading)
    const x = route.x(s) + u
    const heightAt = (t: number) => route.height(s + t * ds, x + t * dx - route.x(s + t * ds))
    const groundY = route.height(s, u),
      y = this.fly ? route.y(this.fly.s) : groundY,
      grade = clamp((heightAt(1.6) - heightAt(-1.6)) / 3.2, -0.65, 0.65)
    this.vehicle.visible = !!this.fly
    this.lamps.visible = uni.lightOn.value > 0
    if (this.fly) {
      this.vehicle.position.set(x, groundY + (Math.abs(u) > 5 ? 0.027 : -0.006), this.origin - s)
      this.vehicle.rotation.set(Math.atan(grade), -heading, 0, 'YXZ')
      this.vehicle.translateX(0.36).translateZ(0.28)
    }
    uni.vehicle.value.set(x, groundY + 1.415, this.origin - s)
    cam.position.set(x, y + 1.415 + Math.sin(s * 1.82) * 0.004, this.origin - s)
    cam.rotation.set(Math.atan(grade), -heading, tilt, 'YXZ')
    cam.translateX(eye.position.x).translateY(eye.position.y).translateZ(eye.position.z)
    cam.quaternion.multiply(eye.quaternion)
    if (this.fly) {
      const f = this.fly
      cam.position.set(f.x, f.y, this.origin - f.s)
      cam.rotation.set(f.pitch, f.yaw, 0, 'YXZ')
    }
    cam.updateMatrixWorld()
    dome.position.copy(cam.position)
    uni.head.value.copy(cam.position)
    uni.ahead.value.set(dx, grade, -ds).normalize()
    this.fog.color.setRGB(uni.mist.value.x, uni.mist.value.y, uni.mist.value.z, T.SRGBColorSpace)
    this.fog.density = uni.haze.value * 0.84
    this.scene.environmentIntensity = 0.22 * uni.daylight.value ** 2
    this.amb.intensity = uni.daylight.value ** 2 * 1.69 + 0.045
    this.sun.intensity = (1 - 0.81 * uni.cloud.value) * uni.daylight.value * 2.15
    this.sun.target.position.copy(cam.position).addScaledVector(uni.ahead.value, 21)
    this.sun.position.copy(this.sun.target.position).addScaledVector(uni.sunlight.value, 88)
    r.shadowMap.needsUpdate = this.q.shadows > 0
    r.info.reset()
    if (this.q.reflections > 0) {
      mirror.copy(cam)
      mirror.position.y = 2 * y - cam.position.y
      mirror.rotation.x = -cam.rotation.x
      mirror.rotation.z = -cam.rotation.z
      mirror.updateMatrixWorld()
      uni.matrixRef.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      for (const c of this.active.values()) for (const m of c.mirrors) m.visible = false
      uni.mirrorPass.value = 1
      for (const mesh of this.ranges.values()) mesh.visible = false
      r.setRenderTarget(this.target)
      r.render(scene, mirror)
      r.setRenderTarget(null)
      for (const mesh of this.ranges.values()) mesh.visible = true
      uni.mirrorPass.value = 0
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

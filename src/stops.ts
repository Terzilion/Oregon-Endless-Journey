import { architecture } from './architecture'
import { forecourts } from './forecourts'
import * as T from 'three'
import { type Route, type Stop, L, smooth } from './route'
import type { Chunk } from './world'
import { tile, uni } from './materials'
import { model } from './models'
import { wagon } from './wagon'
import { signAtlas, atlasRows } from './stopAtlas'
import cedar from './art/stop-cedar-diff.webp'
import normal from './art/stop-cedar-nor_gl.webp'
import arm from './art/stop-cedar-arm.webp'
export { cafes, stations } from './stopAtlas'

const accents = [0x205851, 0x913b26, 0x865526]
const frames = [0xd6ac91, 0x8eabb0, 0xf3daac]
const metal = 0x262c2d,
  stone = 0x888781,
  ivory = 0xd8d1b8,
  trim = 0x47372c,
  left = -Math.PI / 2
const loader = new T.TextureLoader()
function timberMap(url: string) {
  const t = loader.load(url)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}
const boards = timberMap(cedar),
  packed = timberMap(arm)
boards.colorSpace = T.SRGBColorSpace
const wood = new T.MeshStandardMaterial({
  vertexColors: true,
  map: boards,
  normalMap: timberMap(normal),
  aoMap: packed,
  roughnessMap: packed,
  metalnessMap: packed,
  metalness: 1,
})
wood.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <map_fragment>',
    `
    vec3 grain = texture2D(map, vMapUv).rgb;
    diffuseColor.rgb *= mix(vec3(dot(grain,vec3(.2126,.7152,.0722))),grain,.29);
  `
  )
}
const exterior = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.61, metalness: 0.09 })
const illuminated = new T.MeshBasicMaterial({ vertexColors: true, map: signAtlas(), toneMapped: false, alphaTest: 0.4 })
const enamel = new T.MeshStandardMaterial({
  vertexColors: true, metalness: 0.29, roughness: 0.44, roughnessMap: tile('zinc-p'),
  normalMap: tile('zinc-n'), normalScale: new T.Vector2(0.055, 0.055),
})
const lit = new T.MeshBasicMaterial({ vertexColors: true })
const occlusion = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  vertexShader: `
    varying vec2 v;
    varying float fade;
    void main() {
      v = (uv - .5) * 2.;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      fade = 1. - smoothstep(25., 81., gl_Position.w);
    }`,
  fragmentShader: `
    varying vec2 v;
    varying float fade;
    void main() {
      float edge = 1. - smoothstep(.1, 1., length(v));
      gl_FragColor = vec4(.008,.009,.009,.47*edge*fade);
    }`,
})
const cube = new T.BoxGeometry(),
  round = new T.CylinderGeometry(0.5, 0.5, 1, 10),
  plane = new T.PlaneGeometry(),
  floor = plane.clone().rotateX(-Math.PI / 2)
const rgb = new T.Color()
const glass = new T.MeshStandardMaterial({
  transparent: true, depthWrite: false, vertexColors: true, opacity: 0.24,
  metalness: 0.56, roughness: 0.12, envMapIntensity: 2,
})
const stock = new T.MeshStandardMaterial({
  vertexColors: true, roughness: 0.57, emissive: 0x643913, emissiveIntensity: 0.47,
})
const materials = [exterior, illuminated, exterior, wood, occlusion, glass]

// Stamp indexed primitives straight into a site batch. No per-board meshes or material clones.
class Surface {
  pos: number[] = []
  norm: number[] = []
  uv: number[] = []
  color: number[] = []
  index: number[] = []
  add(
    shape: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    tint: number,
    roll: number,
    yaw: number,
    tile: number,
    layer: number
  ) {
    const { position: p, normal: n, uv } = shape.attributes
    const base = this.pos.length / 3,
      cs = Math.cos(roll),
      sn = Math.sin(roll),
      cy = Math.cos(yaw),
      sy = Math.sin(yaw)
    rgb.setHex(tint)
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i) * w,
        py = p.getY(i) * h,
        pz = p.getZ(i) * l,
        dx = px * cs - py * sn
      const nx = n.getX(i),
        ny = n.getY(i),
        nz = n.getZ(i),
        rx = nx * cs - ny * sn
      this.pos.push(x + dx * cy + pz * sy, y + px * sn + py * cs, z - dx * sy + pz * cy)
      this.norm.push(rx * cy + nz * sy, nx * sn + ny * cs, -rx * sy + nz * cy)
      const ao = layer === 1 ? 1 : 0.59 + 0.41 * smooth((y + py) * 0.93)
      this.color.push(rgb.r * ao, rgb.g * ao, rgb.b * ao)
      if (layer === 1) {
        this.uv.push(
          ((tile % 4) + 0.016 + uv.getX(i) * 0.968) / 4,
          1 - (Math.floor(tile / 4) + 0.03 + (1 - uv.getY(i)) * 0.94) / atlasRows
        )
      } else if (layer === 3) {
        this.uv.push(((nx ? l : w) * uv.getX(i)) / 1.46, (h * uv.getY(i)) / 1.85)
      } else if (layer === 4) this.uv.push(uv.getX(i), uv.getY(i))
    }
    const idx = shape.index!.array
    for (let i = 0; i < idx.length; i++) this.index.push(base + idx[i])
  }
  bake(parent: T.Group, layer: number) {
    if (!this.pos.length) return
    const geo = new T.BufferGeometry()
    geo.setIndex(this.index)
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    if (layer !== 4) geo.setAttribute('color', new T.Float32BufferAttribute(this.color, 3))
    if (layer !== 4 && layer !== 1) geo.setAttribute('normal', new T.Float32BufferAttribute(this.norm, 3))
    if (this.uv.length) geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    const mesh = new T.Mesh(geo, materials[layer])
    mesh.castShadow = layer === 0 || layer === 3
    mesh.receiveShadow = mesh.castShadow || layer === 2
    parent.add(mesh)
  }
}
function builder(chunk: Chunk, r: Route, d: number, pivot = 0) {
  const root = new T.Group(),
    detail = new T.Group()
  const yaw = -Math.atan(r.slope(d)),
    grade = (r.y(d - 2) - r.y(d + 2)) * 0.25
  const transform = new T.Matrix4().makeRotationY(yaw)
  transform.elements[1] = -grade * Math.sin(yaw)
  transform.elements[9] = grade * Math.cos(yaw)
  transform.setPosition(r.x(d) + pivot, r.y(d), chunk.idNum * L - d)
  root.matrixAutoUpdate = false
  root.matrix.copy(transform)
  chunk.add(root)
  root.add(detail)
  const parts = materials.map(() => new Surface())
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    hex: number,
    layer = 0,
    roll = 0,
    turn = 0
  ) {
    parts[layer].add(cube, x - pivot, y, z, w, h, l, hex, roll, turn, 31, layer)
  }
  function cylinder(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    hex: number,
    layer = 2,
    roll = 0,
    turn = 0
  ) {
    parts[layer].add(round, x - pivot, y, z, w, h, w, hex, roll, turn, 31, layer)
  }
  function panel(
    tile: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    turn = 0,
    roll = 0,
    tint = 0xffffff
  ) {
    parts[1].add(plane, x - pivot, y, z, w, h, 1, tint, roll, turn, tile, 1)
  }
  function shadow(x: number, z: number, w: number, l: number) {
    parts[4].add(floor, x - pivot, 0.049, z, w, 1, l, 0, 0, 0, 0, 4)
  }
  // Shared Blender buffers stay alive when an individual district is recycled.
  const batches = new Map<string, T.InstancedMesh>()
  function prop(name: string, x: number, y: number, z: number, mat: T.Material = enamel, near = false, yaw = 0) {
    const key = name + '/' + mat.uuid
    let mesh = batches.get(key)
    if (!mesh) {
      mesh = new T.InstancedMesh(model(name), mat, 12)
      mesh.count = 0
      mesh.receiveShadow = mat !== lit
      mesh.castShadow = mat !== lit && !near
      batches.set(key, mesh)
      const group = near ? detail : root
      group.add(mesh)
    }
    mesh.setMatrixAt(mesh.count++, new T.Matrix4().makeRotationY(yaw).setPosition(x - pivot, y, z))
  }
  function solid(x: number, z: number, radius: number) {
    const pos = new T.Vector3(x - pivot, 0, z).applyMatrix4(transform)
    chunk.solids.push({ x: pos.x, s: chunk.idNum * L - pos.z, radius })
  }
  function finish() {
    parts.forEach((s, i) => s.bake(i === 2 ? detail : root, i))
    parts.length = 0
    if (detail.children.length)
      chunk.extras.push((s) => {
        detail.visible = Math.abs(s - d) < 104
      })
  }
  return { block, cylinder, panel, shadow, prop, solid, finish, root }
}
type Builder = ReturnType<typeof builder>

function windowBay(b: Builder, x: number, z: number, width: number, tile: number, turn = 0, tint = 0xffffff) {
  const { block, panel } = b
  const side = turn !== 0
  function mount(
    u: number,
    y: number,
    offset: number,
    w: number,
    h: number,
    l: number,
    hex: number,
    layer = 2
  ) {
    block(x + (side ? -offset : u), y, z + (side ? u : offset), w, h, l, hex, layer, 0, turn)
  }
  mount(0, 1.81, 0.039, width + 0.19, 1.82, 0.1, trim, 0)
  panel(tile, x - (side ? 0.101 : 0), 1.81, z + (side ? 0 : 0.101), width, 1.61, turn, 0, tint)
  for (const sign of [-1, 1]) {
    mount(sign * (width * 0.5 + 0.035), 1.81, 0.116, 0.085, 1.79, 0.075, ivory)
    mount(0, 1.81 + 0.84 * sign, 0.122, width + 0.19, 0.094, 0.084, ivory)
  }
  mount(0, 1.81, 0.112, 0.054, 1.62, 0.054, metal, 0)
  mount(0, 2.24, 0.115, width, 0.054, 0.062, metal, 0)
  mount(0, 0.944, 0.168, width + 0.28, 0.099, 0.32, trim, 0)
  if (tile === 21)
    for (let j = 0; j < 4; j++) mount(0, 2.54 - j * 0.081, 0.121, width, 0.042, 0.024, 0x775e41)
}

function driveThru(b: Builder, x: number, w: number, l: number, brand: number) {
  const { block, panel, cylinder, shadow } = b
  const h = 3.72,
    z = l * 0.5,
    wall = x - w * 0.5,
    pitch = 0.43,
    sheet = brand === 1 ? 0x31403c : 0x363330
  const angle = Math.atan(pitch),
    roofLength = (w * 0.5 + 0.65) / Math.cos(angle),
    peak = h + pitch * w * 0.5
  block(x, 0.087, 0, w + 0.26, 0.56, l + 0.25, stone)
  block(x, 0.406, 0, w + 0.18, 0.135, l + 0.15, trim)
  block(x, h - 0.16, 0, w + 0.21, 0.25, l + 0.21, trim)
  for (const sign of [-1, 1]) {
    const cx = x + sign * (w * 0.25 + 0.29),
      cy = peak - (w * 0.25 + 0.29) * pitch
    block(cx, cy, 0, roofLength + 0.07, 0.154, l + 1.4, sheet, 0, -sign * angle)
    block(cx, cy - 0.112, z + 0.64, roofLength + 0.09, 0.199, 0.14, trim, 0, -sign * angle)
    block(cx, cy - 0.042, z + 0.724, roofLength + 0.1, 0.054, 0.044, ivory, 2, -sign * angle)
    for (let i = 0; i <= (Math.floor((l + 1.3) / 0.61)); i++) {
      const dz = i * 0.61 - z - 0.61
      block(cx, cy + 0.092, dz, roofLength, 0.05, 0.034, 0x48514e, 2, -sign * angle)
    }
    const edge = x + w * 0.5 * sign
    for (const k of [-1, 1]) block(edge, h * 0.5, k * z, 0.21, h, 0.18, trim)
    block(edge + sign * 0.57, h - 0.31, 0, 0.19, 0.19, l + 1.4, metal)
    cylinder(edge + sign * 0.16, (h - 0.28) * 0.5, -z + 0.23, 0.117, h - 0.28, metal)
    for (let i = 0; i < 7; i++)
      block(
        edge + sign * 0.22,
        h - 0.4,
        -z + (i * l) / 6,
        0.71,
        0.133,
        0.105,
        trim,
        2,
        -sign * angle
      )
  }
  block(x, peak + 0.056, 0, 0.235, 0.127, l + 1.44, metal)
  // Recessed gable, timber truss and a narrow glazed transom.
  for (let i = 0; i < 9; i++) {
    const u = ((i - 4) * w) / 9
    block(
      x + u,
      h + pitch * (w * 0.5 - Math.abs(u)) * 0.5 - 0.064,
      0,
      w / 9 + 0.001,
      pitch * (w * 0.5 - Math.abs(u)),
      l - 0.12,
      0x563725
    )
  }
  block(x, h + 0.56, z + 0.15, 0.148, 1.66, 0.15, trim)
  for (const sign of [-1, 1])
    block(x + sign * 0.71, h + 0.34, z + 0.132, 1.53, 0.125, 0.129, trim, 2, -sign * 0.4)
  block(x + w * 0.23, peak - 0.43, -l * 0.23, 0.66, 2.3, 0.77, 0x694736)
  block(x + w * 0.23, peak + 0.74, -l * 0.23, 0.81, 0.079, 0.88, metal, 2)
  cylinder(x + w * 0.23, peak + 1.014, -l * 0.23, 0.24, 0.53, metal)
  cylinder(x + w * 0.23, peak + 1.29, -l * 0.23, 0.399, 0.087, metal)
  const tile = 20
  for (const sign of [-1, 1]) {
    windowBay(b, x + sign * w * 0.276, z, w * 0.28, tile)
    block(x + sign * w * 0.393, 1.76, z + 0.24, 0.181, 3.54, 0.18, trim)
  }
  block(x, 1.31, z + 0.082, 1.32, 2.61, 0.189, trim)
  block(x, 1.34, z + 0.19, 1.066, 2.36, 0.063, accents[brand], 2)
  panel(tile, x, 1.81, z + 0.228, 0.755, 1.13)
  cylinder(x + 0.42, 1.24, z + 0.268, 0.052, 0.365, ivory)
  block(x, 0.102, z + 0.58, w * 0.83, 0.237, 1.11, stone)
  shadow(x, 0, w + 3.1, l + 3.4)
  block(x, 3.53, z + 0.316, w * 0.7, 1.28, 0.249, metal)
  panel(brand, x, 3.53, z + 0.447, w * 0.68, 1.164)
  // Set the side wall back behind the counter. Each bay has a real recess,
  // glass, a back wall and either stock, equipment or a serving hatch.
  const sideCount = 3
  const spacing = l / (sideCount + 0.32)
  const width = (l / sideCount) * 0.72
  const jamb = spacing - width
  block(x + 0.81, h * 0.5, 0, w - 1.62, h, l, frames[brand], 3)
  block(wall + 0.818, 0.464, 0, 1.639, 0.924, l, frames[brand], 3)
  block(wall + 0.818, 3.153, 0, 1.639, 1.139, l, frames[brand], 3)
  for (let i = 0; i <= sideCount; i++) {
    const end = !i || i === sideCount
    const post = end ? (l - spacing * (sideCount - 1) - width) / 2 : jamb
    const dz = end ? (i ? 1 : -1) * (l - post) / 2 : (i - sideCount * 0.5) * spacing
    block(wall + 0.814, 1.755, dz, 1.633, 1.66, post, frames[brand], 3)
  }

  for (let i = 0; i < sideCount; i++) {
    const dz = ((i + 0.5 - sideCount * 0.5) * l) / (sideCount + 0.32)
    const open = i === 1
    panel(20, wall + 1.61, 1.756, dz, width + 0.03, 1.679, left, 0, [0xffe6ce,0xcca475,0xf6e6db,0xd1dde0][i])
    block(wall + 0.68, 0.974, dz, 1.81, 0.108, width + 0.21, trim)
    for (const sign of [-1, 1]) {
      block(wall - 0.05, 1.78, dz + (width / 2 + 0.025) * sign, 0.16, 1.807, 0.114, ivory)
      block(wall - 0.069, 1.78 + sign * 0.833, dz, 0.141, 0.097, width + 0.29, ivory)
      block(wall + 0.82, 2.507, dz + sign * 0.57, 0.56, 0.055, 0.075, 0xffdfa9, 1)
    }
    block(wall - 0.012, 2.203, dz, 0.119, 0.068, width, metal)
    block(wall - 0.037, 2.415, dz, 0.061, 0.368, width, 0x94acb1, 5)
    if (!open) {
      block(wall - 0.033, 1.612, dz, 0.039, 1.162, width, 0x7796a7, 5)
      if (i !== 2)
        block(wall - 0.047, 1.798, dz, 0.074, 1.622, 0.075, metal)
    } else {
      block(wall + 0.106, 1.601, dz - 0.724, 0.038, 1.151, 0.369, 0x7796a7, 5)
      block(wall + 0.086, 1.601, dz - 0.523, 0.056, 1.151, 0.049, metal)
    }
    if (i === 2) {
      panel(22, wall + 0.33, 1.603, dz, 0.78, 1.06, left)
      for (const t of [-1, 1]) cylinder(wall + 0.34, 2.36, dz + t * 0.325, 0.021, 0.49, metal)
    } else if (open) {
      b.prop('espresso', wall + 0.62, 1.032, dz - 0.155, stock, true)
    } else {
      for (let j = 0; j < (i % 2 ? 2 : 3); j++)
        b.prop('shelf', wall + 0.51 + i % 2 * 0.24, 1.04 + j * 0.392, dz, stock, true, i % 2 * Math.PI)
    }

    b.prop('sconce', wall - 0.12, 2.578, dz, enamel, true)
    b.prop('sconceLight', wall - 0.12, 2.578, dz, lit, true)
  }
  for (const sign of [-1, 1]) {
    b.prop('planter', x + sign * (w * 0.42), 0.04, z + 1.32, exterior, true)
    b.prop('planter', wall - 0.32, 0.04, sign * (z + 1.42), exterior, true)
    shadow(x + sign * (w * 0.42), z + 1.32, 1.82, 1.9)
    shadow(wall - 0.32, sign * (z + 1.42), 1.88, 1.76)
  }
  panel(23, x + w * 0.275, 1.805, z + 0.206, 0.957, 0.461)
  block(wall - 0.72, 3.021, 0, 1.65, 0.116, l + 0.35, sheet, 0, 0.125)
  block(wall - 1.54, 2.856, 0, 0.117, 0.212, l + 0.51, accents[brand])
  block(wall - 1.57, 2.722, 0, 0.113, 0.053, l + 0.54, 0xffbe64, 1)
  for (const sign of [-1, 1]) {
    block(wall - 1.36, 1.381, sign * (z - 0.263), 0.196, 2.78, 0.197, trim)
    block(wall - 1.36, 0.252, sign * (z - 0.263), 0.288, 0.613, 0.27, stone, 2)
    shadow(wall - 1.36, sign * (z - 0.263), 1.25, 1.25)
    block(wall - 0.87, 2.513, sign * (z - 0.263), 1.224, 0.143, 0.131, trim, 2, 0.646)
  }
  block(wall - 0.326, 1.09, 0, 0.71, 0.13, 2.61, 0xb3825b)
  for (const z of [-0.77, -0.65, -0.53, 0.65, 0.77]) {
    cylinder(wall - 0.44, 1.25, z, 0.098, 0.189, ivory)
    cylinder(wall - 0.44, 1.349, z, 0.11, 0.022, metal)
  }
  b.prop('bin', wall - 1.07, 0.03, -z - 0.54, enamel, true)
  panel(29, wall - 1.64, 2.91, 0, 1.44, 0.55, left)
  for (let j = -5; j <= 5; j++) {
    const y = 2.5 + 0.142 * (j / 5) ** 2
    cylinder(wall - 1.47, y, j * 0.633, 0.062, 0.105, 0xffda8a, 1)
    cylinder(wall - 1.47, (2.75 + y) * 0.5, j * 0.633, 0.018, 2.75 - y, metal)
  }
  block(wall - 0.92, 1.36, z + 0.51, 1.16, 1.67, 0.156, trim)
  block(wall - 0.92, 0.334, z + 0.51, 0.118, 0.842, 0.127, metal)
  shadow(wall - 0.92, z + 0.51, 1.39, 0.91)
  panel(22, wall - 0.92, 1.36, z + 0.599, 1.059, 1.55)
}

// Fixed light count keeps the same shader variants while crossing districts.
// Each pool is centred beneath a fitting, clear of the support columns.
const lamps = Array.from({ length: 6 }, () => new T.PointLight(0xffdbac, 0, 14, 2))
let lampOwner: T.Group | null = null
function siteLamp(chunk: Chunk, b: Builder, stop: Stop) {
  const { d, brand, kind } = stop
  const gas = kind === 'fuel'
  const [x, z] = forecourts[brand].pumps[3]
  const locations = gas
    ? [[9.75, 3.91, -5.2], [9.75, 3.91, 5.2], [x - 2.21, 3.91, z - 4.9],
       [x - 2.21, 3.91, z + 4.9], [29.12, 3.18, 3.8], [29.12, 3.18, -5.8]]
    : [-1, 0, 1].map((k) => [11.93, 2.46, k * 2.26])
  const pools = locations.map(([x, y, z]) => new T.Vector3(x - 9.6, y, z).applyMatrix4(b.root.matrix))
  const dim = () => {
    if (lampOwner !== b.root) return
    for (const lamp of lamps) lamp.intensity = 0
    lampOwner = null
  }
  chunk.extras.push((s) => {
    const dist = Math.abs(s - d)
    if (dist >= 145) return dim()
    lampOwner = b.root
    lamps.forEach((lamp, i) => {
      if (chunk.parent && lamp.parent !== chunk.parent) chunk.parent.add(lamp)
      if (pools[i]) lamp.position.copy(pools[i]).add(chunk.position)
      const power = gas ? (i < 4 ? 61 : 36) : (i < 3 ? 5.8 : 0)
      lamp.intensity = power * (1 - 0.94 * uni.daylight.value) * smooth((145 - dist) / 55)
    })
  })
  chunk.disposeActions.push(dim)
}

function pylon(chunk: Chunk, r: Route, f: Stop, logo: number) {
  const x = 18.9, y = 4.48, width = 3.86
  const b = builder(chunk, r, f.d - 18, x)
  const { shadow, cylinder, block, panel } = b
  shadow(x, 0, 3.54, 1.87)
  b.solid(x, 0, 1.26)
  for (const k of [-1, 1]) {
    block(x + 1.6 * k, 1.927, 0, 0.25, 4.27, 0.291, trim)
    block(x + 1.6 * k, 0.264, 0, 0.414, 0.74, 0.418, stone)
  }
  block(x, y, 0, width + 0.197, 2.123, 0.352, metal)
  panel(logo, x, y, 0.184, width, 1.918)
  block(x, y + 1.155, 0, width + 0.467, 0.199, 0.756, trim)
  for (const k of [-1, 0, 1]) {
    block(x + 1.37 * k, y + 1.19, 0.334, 0.056, 0.087, 0.731, metal, 2)
    cylinder(x + 1.37 * k, y + 1.083, 0.647, 0.229, 0.127, metal)
    cylinder(x + 1.37 * k, y + 1.021, 0.647, 0.188, 0.025, 0xffd798, 1)
  }
  b.finish()
}

export function stopSite(chunk: Chunk, r: Route, f: Stop) {
  const { kind, d, brand } = f,
    coffee = kind === 'coffee',
    gas = kind === 'fuel',
    ford = kind === 'ford'
  const logo = brand + (gas ? 3 : 0),
    u = f.side * 6.58
  const board = builder(chunk, r, d - (ford ? 154 : 82), u)
  for (const k of [-1, 1]) {
    const x=u+k*.893
    board.solid(x, 0, 0.84)
    board.cylinder(x,1.36,-.093,.093,3.04,metal,0)
    board.cylinder(x,.07,-.093,.132,.188,stone,0)
    for (const y of [2.02,2.77]) board.cylinder(x,y,-.093,.116,.048,stone)
    board.shadow(x,-.093,.55,.47)
  }
  board.block(u, 2.59, 0, 2.83, 1.477, 0.084, metal)
  board.panel(ford ? (f.side < 0 ? 12 : 13) : kind === 'rest' ? 14 : logo + 6, u, 2.59, 0.05, 2.801, 1.45)
  board.finish()
  if (ford) {
    const barrier = builder(chunk, r, d - 28)
    for (const k of [-3, 0, 3]) {
      barrier.block(k, 0.826, 0, 0.132, 1.835, 0.147, ivory)
      barrier.block(k, 0.143, 0, 0.37, 0.229, 1.15, metal)
      barrier.cylinder(k, 1.824, 0, 0.18, 0.234, 0xff8d1c, 1)
    }
    for (const y of [0.643, 1.23]) {
      barrier.block(0, y, 0, 8.35, 0.372, 0.16, 0xd94712)
      for (let i = -6; i <= 6; i++)
        barrier.block(i * 0.642, y, 0.094, 0.192, 0.412, 0.028, 0xffefd7, 1, -0.465)
    }
    barrier.block(0, 2.064, 0, 2.73, 1.183, 0.147, metal)
    barrier.panel(15, 0, 2.064, 0.092, 2.68, 1.128)
    barrier.finish()
    chunk.extras.push((s, flood) => {
      barrier.root.visible = flood && s < d + 3
    })
    return
  }
  const site = builder(chunk, r, d, 9.6),
    { block, shadow } = site
  const parking = gas ? 26.1 : 20.31
  for (let k = 0; k < 5; k++) {
    const z = 10.4 + k * 3.14
    block(parking + 0.33, 0.037, z, 5.37, 0.024, 0.092, ivory)
    if (k < 4) block(parking + 2.72, 0.115, z + 1.57, 0.196, 0.146, 1.62, stone, 2)
  }
  // Offset the parked wagon from the wheel stop. Leave the service lanes open.
  const bay = 15.11
  const turn = (coffee ? -1 : 1) * Math.PI / 2
  const parked = wagon(brand)
  parked.position.set(parking - 9.6, 0.026, bay)
  parked.rotation.y = turn
  site.root.add(parked)
  for (const dx of [-1.46, 0, 1.46]) {
    site.solid(parking + dx, bay, 1.85)
    if (dx) for (const t of [-1, 1]) shadow(parking + dx, bay + t * 0.84, 1.17, 0.8)
  }
  if (coffee || gas) siteLamp(chunk, site, f)
  if (coffee) {
    pylon(chunk, r, f, logo)
    driveThru(site, 16.61, 6.28, 7.84, brand)
  }
  if (gas) {
    const layout = forecourts[brand]
    const station = architecture(layout.name)
    station.position.x = -9.6
    site.root.add(station)
    site.solid(12, 24, 1.35)
    shadow(12, 24, 2.46, 2.25)
    shadow(35, -1, 16, 36)
    for (const [x, z] of layout.pumps) {
      shadow(x, z - 0.55, 4.76, 8.96)
      shadow(x, z - 0.55, 2.78, 5.42)
    }
    const names = ['Lodge', 'Studio', 'Pines', 'Suites', 'Cottage']
    const widths = [24.5, 14, 14, 24, 10.5]
    for (const [j, offset] of [-53, -18, 19, 54].entries()) {
      const idx = (brand + j + Math.abs(f.id - 1)) % names.length
      const x = idx % 2 ? -26 : -21 - (j % 2) * 2
      const house = builder(chunk, r, d + offset, x)
      const model = architecture(names[idx])
      model.rotation.y = Math.PI / 2
      house.root.add(model)
      const half = widths[idx] / 2
      house.shadow(x + 1, 0, 18, widths[idx] + 8)
      for (let z = -half + 1; z < half + 1; z += 2)
        for (const dx of [-3, 0, 3, 5]) house.solid(x + dx, z, 2.02)
      house.finish()
    }
  }
  if (!gas) {
    for (let i = -1; i <= 1; i++) {
      const z = coffee ? -10.54 + i * 3.78 : i * 7.11,
        x = coffee ? 18.56 : 17.44
      shadow(x, z, 3.65, 3.23)
      site.solid(x, z, 2.04)
      for (let j = -2; j <= 2; j++) block(x, 0.791, z + j * 0.205, 2.18, 0.083, 0.194, trim)
      for (const sign of [-1, 1]) {
        block(x, 0.475, z + sign * 0.91, 2.18, 0.092, 0.375, trim)
        block(x + sign * 0.679, 0.406, z, 0.092, 0.088, 2.213, metal)
        for (const k of [-1, 1])
          block(x + sign * 0.679, 0.386, z + k * 0.48, 0.094, 0.841, 0.114, metal, 2, sign * 0.339)
      }
    }
  }
  site.finish()
}

export function roadSign(chunk: Chunk, r: Route, s: number) {
  const x = 5.86,
    { block, panel, cylinder, shadow, solid, finish } = builder(chunk, r, s, x)
  solid(x, 0, 0.89)
  cylinder(x,1.392,-.072,.078,3.029,stone,0)
  cylinder(x,.104,-.072,.118,.24,metal,0)
  for (const y of [2.16,2.74]) cylinder(x,y,-.072,.103,.057,metal)
  shadow(x,-.072,.49,.48)
  const bend = r.slope(s + 70) - r.slope(s)
  if (Math.abs(bend) > 0.23) {
    block(x, 2.476, 0, 0.975, 0.975, 0.069, metal, 0, Math.PI * 0.25)
    panel(bend > 0 ? 18 : 17, x, 2.476, 0.047, 0.96, 0.96, 0, Math.PI * 0.25)
  } else {
    block(x, 2.42, 0, 0.883, 1.122, 0.067, metal)
    panel(16, x, 2.42, 0.041, 0.86, 1.1)
  }
  finish()
}

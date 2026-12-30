import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import * as T from 'three'
import { type Route, type Stop, L, smooth } from './route'
import type { Chunk } from './world'
import { contact } from './profile'
import { signAtlas } from './stopAtlas'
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
const illuminated = new T.MeshBasicMaterial({ vertexColors: true, map: signAtlas(), toneMapped: false })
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
const pane = new T.MeshStandardMaterial({
  color: 0x516464,
  metalness: 0.43,
  roughness: 0.115,
  envMapIntensity: 3.1,
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
  side: T.DoubleSide,
  forceSinglePass: true,
})
const eased = new RoundedBoxGeometry(1, 1, 1, 1, 0.068)
const cube = new T.BoxGeometry(),
  round = new T.CylinderGeometry(0.5, 0.5, 1, 10),
  plane = new T.PlaneGeometry(),
  floor = plane.clone().rotateX(-Math.PI / 2)
const rgb = new T.Color()
const materials = [exterior, illuminated, exterior, wood, occlusion, pane]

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
      // Apply inverse transpose for nonuniformly scaled rounded mouldings.
      const length = Math.hypot(n.getX(i) / w, n.getY(i) / h, n.getZ(i) / l)
      const nx = n.getX(i) / w / length,
        ny = n.getY(i) / h / length,
        nz = n.getZ(i) / l / length,
        rx = nx * cs - ny * sn
      this.pos.push(x + dx * cy + pz * sy, y + px * sn + py * cs, z - dx * sy + pz * cy)
      this.norm.push(rx * cy + nz * sy, nx * sn + ny * cs, -rx * sy + nz * cy)
      const ao = layer === 1 ? 1 : 0.59 + 0.41 * smooth((y + py) * 0.93)
      this.color.push(rgb.r * ao, rgb.g * ao, rgb.b * ao)
      if (layer === 1) {
        this.uv.push(
          ((tile % 4) + 0.016 + uv.getX(i) * 0.968) / 4,
          1 - (Math.floor(tile / 4) + 0.03 + (1 - uv.getY(i)) * 0.94) / 8
        )
      } else if (layer === 3) {
        this.uv.push(((nx ? l : w) * uv.getX(i)) / 1.46, (h * uv.getY(i)) / 1.85)
      } else if (layer === 4) this.uv.push(uv.getX(i), uv.getY(i))
    }
    const idx = shape.index?.array
    if (idx) for (let i = 0; i < idx.length; i++) this.index.push(base + idx[i])
    else for (let i = 0; i < p.count; i++) this.index.push(base + i)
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
  const anchor = contact(r, d, pivot)
  transform.setPosition(anchor.x, anchor.y, chunk.idNum * L - d)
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
    const bevel = (layer === 0 || layer === 2) && Math.min(w, h, l) > 0.075 && Math.max(w, h, l) < 2.5
    parts[layer].add(bevel ? eased : cube, x - pivot, y, z, w, h, l, hex, roll, turn, 31, layer)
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
  function glass(x: number, y: number, z: number, w: number, h: number, turn: number) {
    parts[5].add(plane, x - pivot, y, z, w, h, 1, 0xffffff, 0, turn, 0, 5)
  }
  function shadow(x: number, z: number, w: number, l: number) {
    parts[4].add(floor, x - pivot, 0.012, z, w, 1, l, 0, 0, 0, 0, 4)
  }
  function finish() {
    parts.forEach((s, i) => s.bake(i === 2 ? detail : root, i))
    parts.length = 0
    if (detail.children.length)
      chunk.extras.push((s) => {
        detail.visible = Math.abs(s - d) < 104
      })
  }
  return { block, cylinder, panel, glass, shadow, finish, root }
}
type Builder = ReturnType<typeof builder>

function windowBay(b: Builder, x: number, z: number, width: number, tile: number, turn = 0, tint = 0xffffff) {
  const { block, panel } = b
  const side = turn !== 0,
    facing = Math.sign(turn)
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
    block(x + (side ? facing * offset : u), y, z + (side ? u : offset), w, h, l, hex, layer, 0, turn)
  }
  mount(0, 1.81, 0.039, width + 0.19, 1.82, 0.1, trim, 0)
  panel(tile, x + facing * 0.101, 1.81, z + (side ? 0 : 0.101), width, 1.61, turn, 0, tint)
  for (const sign of [-1, 1]) {
    mount(sign * (width * 0.5 + 0.035), 1.81, 0.116, 0.085, 1.79, 0.075, ivory)
    mount(0, 1.81 + 0.84 * sign, 0.122, width + 0.19, 0.094, 0.084, ivory)
  }
  b.glass(x + facing * 0.109, 1.81, z + (side ? 0 : 0.109), width, 1.61, turn)
  mount(0, 1.81, 0.112, 0.054, 1.62, 0.054, metal, 0)
  mount(0, 2.24, 0.115, width, 0.054, 0.062, metal, 0)
  mount(0, 0.944, 0.168, width + 0.28, 0.099, 0.32, trim, 0)
  if (tile === 21)
    for (let j = 0; j < 4; j++) mount(0, 2.54 - j * 0.081, 0.121, width, 0.042, 0.024, 0x775e41)
}

function cabin(b: Builder, x: number, w: number, l: number, brand: number, kind: 'coffee' | 'fuel' | 'home') {
  const { block, panel, cylinder, shadow } = b,
    home = kind === 'home',
    coffee = kind === 'coffee'
  const h = home ? 3.05 + 0.22 * brand : 3.72,
    z = l * 0.5,
    wall = x - w * 0.5,
    pitch = home ? 0.345 + 0.083 * brand : 0.43,
    sheet = brand === 1 ? 0x31403c : 0x363330
  const angle = Math.atan(pitch),
    roofLength = (w * 0.5 + 0.65) / Math.cos(angle),
    peak = h + pitch * w * 0.5
  block(x, h * 0.5, 0, w, h, l, frames[brand], 3)
  block(x, 0.087, 0, w + 0.26, 0.56, l + 0.25, stone)
  block(x, 0.406, 0, w + 0.18, 0.135, l + 0.15, trim)
  block(x, h - 0.16, 0, w + 0.21, 0.25, l + 0.21, trim)
  for (const sign of [-1, 1]) {
    const cx = x + sign * (w * 0.25 + 0.29),
      cy = peak - (w * 0.25 + 0.29) * pitch
    block(cx, cy, 0, roofLength + 0.07, 0.154, l + 1.4, sheet, 0, -sign * angle)
    block(cx, cy - 0.112, z + 0.64, roofLength + 0.09, 0.199, 0.14, trim, 0, -sign * angle)
    block(cx, cy - 0.042, z + 0.724, roofLength + 0.1, 0.054, 0.044, ivory, 2, -sign * angle)
    for (let i = 0; i <= (home ? 4 : Math.floor((l + 1.3) / 0.61)); i++) {
      const dz = home ? (i * l) / 4 - z : i * 0.61 - z - 0.61
      block(cx, cy + 0.092, dz, roofLength, 0.05, 0.034, 0x48514e, 2, -sign * angle)
    }
    const edge = x + w * 0.5 * sign
    for (const k of [-1, 1]) block(edge, h * 0.5, k * z, 0.21, h, 0.18, trim)
    block(edge + sign * 0.57, h - 0.31, 0, 0.19, 0.19, l + 1.4, metal)
    cylinder(edge + sign * 0.16, (h - 0.28) * 0.5, -z + 0.23, 0.117, h - 0.28, metal)
    for (let i = 0; i < (home ? 3 : 7); i++)
      block(
        edge + sign * 0.22,
        h - 0.4,
        -z + (i * l) / (home ? 2 : 6),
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
  const tile = home ? 21 : coffee ? 20 : 19
  for (const sign of [-1, 1]) {
    windowBay(b, x + sign * w * 0.276, z, w * 0.28, tile, 0, home && sign > 0 ? 0x706356 : 0xffffff)
    if (!home) block(x + sign * w * 0.393, 1.76, z + 0.24, 0.181, 3.54, 0.18, trim)
  }
  block(x, 1.31, z + 0.082, 1.32, 2.61, 0.189, trim)
  block(x, 1.34, z + 0.19, 1.066, 2.36, 0.063, accents[brand], 2)
  panel(tile, x, 1.81, z + 0.228, 0.755, 1.13)
  cylinder(x + 0.42, 1.24, z + 0.268, 0.052, 0.365, ivory)
  block(x, 0.102, z + 0.58, w * 0.83, 0.237, 1.11, stone)
  // A drip edge, riser and a recessed mat ground the entry in the apron.
  block(x, 0.054, z + 1.28, 1.89, 0.134, 0.38, 0x757570, 2)
  block(x, 0.228, z + 0.59, 1.29, 0.022, 0.63, 0x342f28, 2)
  shadow(x, z + 1.06, 3.14, 1.78)
  shadow(x, 0, w + 3.1, l + 3.4)
  for (const sign of [-1, 1]) {
    const pipe = x + sign * (w * 0.5 + 0.16)
    block(pipe + 0.21 * sign, h - 0.35, -z + 0.23, 0.48, 0.097, 0.12, metal, 2)
    for (const y of [0.35, h * 0.49, h - 0.68]) {
      cylinder(pipe, y, -z + 0.23, 0.142, 0.051, stone)
      block(pipe - 0.075 * sign, y, -z + 0.23, 0.14, 0.042, 0.052, metal, 2)
    }
    block(pipe, 0.071, -z + 0.23, 0.41, 0.15, 0.55, stone, 2)
    shadow(pipe, -z + 0.23, 0.94, 0.87)
  }
  if (home) {
    // The highway faces the long side of these houses.
    for (const dir of [-1, 1]) {
      const facade = x + dir * w * 0.5
      for (const dz of [-l * 0.253, l * 0.253]) {
        windowBay(b, facade, dz, 1.78, 21, -dir * left, 0x948677)
        if (brand !== 1)
          for (const k of [-1, 1]) {
            block(facade + dir * 0.126, 1.82, dz + 1.184 * k, 0.073, 1.81, 0.386, accents[brand], 2)
            for (let j = 0; j < 12; j++)
              block(facade + dir * 0.174, 1.1 + j * 0.13, dz + 1.184 * k, 0.026, 0.067, 0.348, trim, 2)
          }
      }
    }
    const porch = 1.27 + 0.54 * brand
    for (const sign of [-1, 1]) {
      block(x + sign * porch * 0.5, 2.978, z + 0.697, porch * 1.1, 0.14, 1.73, sheet, 0, -sign * 0.205)
      block(x + sign * (porch - 0.17), 1.436, z + 1.06, 0.141, 2.82, 0.141, trim)
      block(x + sign * (porch - 0.17), 0.434, z + 1.06, 0.264, 0.67, 0.264, stone)
      block(x + sign * (porch - 0.454), 2.52, z + 1.06, 0.844, 0.104, 0.108, trim, 2, -sign * 0.71)
      for (const level of [0.41, 1.07])
        block(x + sign * (porch - 0.17), level, z + 0.59, 0.089, 0.092, 1.06, ivory, 2)
      for (let j = 1; j <= 6; j++)
        block(x + sign * (porch - 0.17), 0.75, z + 0.128 * j, 0.042, 0.61, 0.042, ivory, 2)
    }
    cylinder(x, 2.641, z + 0.961, 0.21, 0.24, 0xffdb9c, 1)
    cylinder(x, 2.864, z + 0.961, 0.036, 0.238, metal)
    return
  }
  block(x, 3.53, z + 0.316, w * 0.7, 1.28, 0.249, metal)
  panel(coffee ? brand : brand + 3, x, 3.53, z + 0.447, w * 0.68, 1.164)
  const sideCount = coffee ? 3 : 4
  for (let i = 0; i < sideCount; i++) {
    const dz = ((i + 0.5 - sideCount * 0.5) * l) / (sideCount + 0.32)
    windowBay(b, wall, dz, (l / sideCount) * 0.72, tile, left)
    block(wall - 0.432, 2.63, dz, 0.437, 0.103, 0.124, metal, 2, 0.56)
    cylinder(wall - 0.748, 2.84, dz, 0.235, 0.094, 0xffd692, 1)
  }
  panel(23, x + w * 0.275, 1.805, z + 0.206, 0.957, 0.461)
  block(wall - 0.72, 3.021, 0, 1.65, 0.116, l + 0.35, sheet, 0, 0.125)
  block(wall - 1.54, 2.856, 0, 0.117, 0.212, l + 0.51, accents[brand])
  block(wall - 1.57, 2.722, 0, 0.113, 0.053, l + 0.54, 0xffbe64, 1)
  for (const sign of [-1, 1]) {
    block(wall - 1.36, 1.381, sign * (z - 0.263), 0.196, 2.78, 0.197, trim)
    block(wall - 1.36, 0.252, sign * (z - 0.263), 0.288, 0.613, 0.27, stone, 2)
    shadow(wall - 1.36, sign * (z - 0.263), 1.25, 1.25)
    block(wall - 0.92, 2.548, sign * (z - 0.263), 0.982, 0.143, 0.131, trim, 2, 0.51)
  }
  if (coffee) {
    block(wall - 0.326, 1.09, 0, 0.71, 0.13, 2.61, 0xb3825b)
    for (const z of [-0.77, -0.65, -0.53, 0.65, 0.77]) {
      cylinder(wall - 0.44, 1.25, z, 0.098, 0.189, ivory)
      cylinder(wall - 0.44, 1.349, z, 0.11, 0.022, metal)
    }
    panel(29, wall - 1.605, 2.91, 0, 1.44, 0.55, left)
    for (let j = -5; j <= 5; j++) {
      const y = 2.5 + 0.142 * (j / 5) ** 2
      cylinder(wall - 1.47, y, j * 0.633, 0.062, 0.105, 0xffda8a, 1)
      cylinder(wall - 1.47, (2.75 + y) * 0.5, j * 0.633, 0.018, 2.75 - y, metal)
    }
    block(wall - 0.92, 1.36, z + 0.51, 1.16, 1.67, 0.156, trim)
    block(wall - 0.92, 0.334, z + 0.51, 0.118, 0.842, 0.127, metal)
    shadow(wall - 0.92, z + 0.51, 1.39, 0.91)
    panel(22, wall - 0.92, 1.36, z + 0.599, 1.059, 1.55)
  } else {
    panel(30, wall - 1.605, 3.02, 0, 2.34, 0.731, left)
    block(wall - 0.395, 0.073, 0, 1.98, 0.241, l + 0.85, stone)
  }
}

function fuelIsland(b: Builder, brand: number) {
  const { block, panel, cylinder, shadow } = b,
    h = 4.72 + brand * 0.123,
    length = 17.33 + brand * 0.56,
    paint = accents[brand]
  // Deep fascia, rolled trim, soffit louvers and recessed fluorescent fittings.
  block(11.42, h, 0, 10.06, 0.694, length, paint)
  block(11.42, h + 0.357, 0, 10.12, 0.105, length + 0.041, metal)
  block(11.42, h - 0.36, 0, 10.095, 0.079, length + 0.048, 0xffd78e, 1)
  block(11.42, h - 0.428, 0, 10.064, 0.108, length + 0.02, 0xafaca0)
  block(11.42, h + 0.12, 0, 10.082, 0.114, length + 0.022, ivory)
  panel(brand + 3, 11.418, h + 0.044, length * 0.5 + 0.041, 2.772, 0.682)
  panel(brand + 3, 6.356, h + 0.044, 2.58, 2.772, 0.682, left)
  for (let i = 0; i < 19; i++) block(11.42, h - 0.492, (i - 9) * 0.95, 9.98, 0.025, 0.032, 0x5b5750, 2)
  for (const i of [-1, 0, 1]) {
    const z = i * 5.57
    shadow(12.12, z, 3.19, 4.7)
    for (const s of [-1, 1]) {
      block(11.59 + s * 2.15, h - 0.534, z, 1.084, 0.109, 1.69, metal)
      for (let k = -1; k <= 1; k++)
        block(11.59 + s * 2.15 + k * 0.28, h - 0.592, z, 0.21, 0.03, 1.493, 0xfff0cc, 1)
      cylinder(11.48, 0.537, z + s * 1.262, 0.16, 1.12, 0xf6b036, 0)
      cylinder(11.48, 0.941, z + s * 1.262, 0.169, 0.088, 0xf7ecc9, 1)
      cylinder(11.48, 1.108, z + s * 1.262, 0.158, 0.037, metal)
    }
    block(12.414, h * 0.5, z, 0.344, h, 0.354, metal)
    block(12.414, 2.554, z, 0.397, 2.982, 0.404, stone, 2)
    block(12.096, 0.142, z, 1.428, 0.282, 2.274, stone)
    block(12.096, 0.091, z, 1.472, 0.13, 2.35, 0x4c5050)
    block(11.914, 1.189, z, 0.815, 1.907, 1.22, ivory)
    block(11.914, 0.698, z, 0.844, 0.815, 1.24, paint)
    block(11.914, 0.348, z, 0.891, 0.123, 1.292, metal)
    block(11.914, 2.179, z, 0.981, 0.18, 1.471, paint)
    block(11.914, 2.058, z, 0.96, 0.043, 1.445, 0xffdfaa, 1)
    block(11.911, 1.531, z, 0.846, 0.771, 1.243, metal)
    b.glass(11.461, 1.565, z, 0.96, 0.53, left)
    // Steel hose couplings, fuel selector collars and a recessed reader.
    for (const j of [-1, 0, 1]) {
      const x = 11.412
      cylinder(x, 1.098, z + 0.267 * j, 0.079, 0.033, stone, 2, Math.PI / 2)
      cylinder(x - 0.018, 1.098, z + 0.267 * j, 0.065, 0.016, j === 0 ? 0xd4a335 : 0x262925, 2, Math.PI / 2)
    }
    block(11.468, 1.313, z + 0.39, 0.061, 0.101, 0.161, 0x393e3d, 2)
    block(11.433, 1.32, z + 0.39, 0.019, 0.016, 0.119, 0x0d1112, 2)
    panel(24, 11.479, 1.565, z, 0.959, 0.529, left)
    panel(25, 11.47, 0.687, z, 0.811, 0.434, left)
    panel(27 - i, 11.472, 1.531, z - 0.51, 0.139, 0.139, left)
    block(12.09, 3.53, z, 0.734, 0.61, 0.754, paint)
    panel(27 - i, 12.09, 3.53, z + 0.382, 0.542, 0.542)
    panel(27 - i, 11.717, 3.53, z, 0.542, 0.542, left)
    for (const k of [-1, 0, 1])
      block(11.456, 1.097, z + k * 0.267, 0.094, 0.149, 0.213, k === 0 ? 0xc19440 : 0x282e2b, 2)
    block(11.941, 1.366, z + 0.684, 0.179, 0.512, 0.127, 0x151b1b, 2, 0.218)
    block(11.771, 1.419, z + 0.704, 0.144, 0.358, 0.102, paint, 2, -0.41)
    cylinder(11.822, 1.627, z + 0.688, 0.049, 0.223, stone, 2, -0.464)
    // Hose follows a continuous U, with a proper circular cross-section.
    for (const sign of [-1, 1]) {
      const px = 11.94 + sign * 0.247,
        top = sign > 0 ? 2.135 : 1.324
      cylinder(px, (top + 0.68) * 0.5, z + 0.742, 0.055, top - 0.68, 0x171a1b)
    }
    for (let j = 0; j < 9; j++) {
      const a = (Math.PI * (j + 0.5)) / 9
      cylinder(
        11.94 + 0.247 * Math.cos(a),
        0.68 - 0.247 * Math.sin(a),
        z + 0.742,
        0.055,
        0.092,
        0x171a1b,
        2,
        -a
      )
    }
  }
}

// Reposition a single light instead of changing the renderer's light count on every approach.
const lamp = new T.PointLight(0xffcb8b, 0, 15, 2)
let lampOwner: T.Group | null = null
function siteLamp(chunk: Chunk, b: Builder, d: number, gas: boolean) {
  const pos = new T.Vector3(gas ? 0.04 : 2.33, gas ? 3.96 : 2.51, gas ? 0 : 0.856).applyMatrix4(b.root.matrix)
  chunk.extras.push((s) => {
    if (chunk.parent && lamp.parent !== chunk.parent) chunk.parent.add(lamp)
    const dist = Math.abs(s - d)
    if (dist < 145) {
      lampOwner = b.root
      lamp.position.copy(pos).add(chunk.position)
      lamp.intensity = (gas ? 56 : 17) * smooth((145 - dist) / 55)
    } else if (lampOwner === b.root) lamp.intensity = 0
  })
  chunk.disposeActions.push(() => {
    if (lampOwner === b.root) {
      lamp.intensity = 0
      lampOwner = null
    }
  })
}

function pylon(chunk: Chunk, r: Route, f: Stop, logo: number) {
  const gas = f.kind === 'fuel',
    x = gas ? 17.33 : 18.9,
    b = builder(chunk, r, f.d - 18, x)
  const { block, cylinder, panel, shadow } = b,
    y = gas ? 5.89 : 4.48,
    width = gas ? 4.21 : 3.86
  shadow(x, 0, 3.54, 1.87)
  if (gas) {
    cylinder(x, 2.51, 0, 0.371, 5.1, metal, 0)
    cylinder(x, 0.29, 0, 0.772, 0.673, stone)
    block(x, 3.66, 0, 3.129, 1.64, 0.307, metal)
    panel(25, x, 3.66, 0.163, 2.982, 1.51)
  } else {
    for (const k of [-1, 1]) {
      block(x + 1.6 * k, 1.927, 0, 0.25, 4.27, 0.291, trim)
      block(x + 1.6 * k, 0.264, 0, 0.414, 0.74, 0.418, stone)
    }
  }
  block(x, y, 0, width + 0.197, 2.123, 0.352, metal)
  panel(logo, x, y, 0.184, width, 1.918)
  if (!gas) {
    block(x, y + 1.155, 0, width + 0.467, 0.199, 0.756, trim)
    for (const k of [-1, 0, 1]) {
      block(x + 1.37 * k, y + 1.19, 0.334, 0.056, 0.087, 0.731, metal, 2)
      cylinder(x + 1.37 * k, y + 1.083, 0.647, 0.229, 0.127, metal)
      cylinder(x + 1.37 * k, y + 1.021, 0.647, 0.188, 0.025, 0xffd798, 1)
    }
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
    const x = u + k * 0.893
    board.cylinder(x, 1.36, -0.093, 0.093, 3.04, metal, 0)
    board.cylinder(x, 0.07, -0.093, 0.132, 0.188, stone, 0)
    for (const y of [2.02, 2.77]) board.cylinder(x, y, -0.093, 0.116, 0.048, stone)
    board.shadow(x, -0.093, 0.55, 0.47)
  }
  board.block(u, 2.59, 0, 2.83, 1.477, 0.084, metal)
  board.panel(ford ? (f.side < 0 ? 12 : 13) : kind === 'rest' ? 14 : logo + 6, u, 2.59, 0.05, 2.801, 1.45)
  for (const y of [2.05, 3.13]) {
    board.block(u, y, -0.066, 2.64, 0.077, 0.046, stone, 2)
    for (const side of [-1, 1]) {
      board.block(u + side * 0.893, y, -0.143, 0.159, 0.059, 0.041, metal, 2)
      board.block(u + side * 0.893, y, 0.056, 0.039, 0.039, 0.018, stone, 2, Math.PI / 4)
    }
  }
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
  for (let k = 0; k < 5; k++) {
    const z = 10.4 + k * 3.14
    block(20.64, 0.037, z, 5.37, 0.024, 0.092, ivory)
    if (k < 4) block(23.03, 0.115, z + 1.57, 0.196, 0.146, 1.62, stone, 2)
  }
  if (coffee || gas) {
    pylon(chunk, r, f, logo)
    cabin(site, coffee ? 16.61 : 22.74, coffee ? 6.28 : 7.92, coffee ? 7.84 : 14.42, brand, kind)
    siteLamp(chunk, site, d, gas)
    if (gas) {
      fuelIsland(site, brand)
      // Loosely spaced cabins follow the curving opposite verge independently.
      for (const [j, offset] of [-53, -22, 16, 54].entries()) {
        const x = -19 - (j % 2) * 4.5,
          house = builder(chunk, r, d + offset, x)
        cabin(house, x, 7.53 + j * 0.42, 9 + (j % 3), (brand + j) % 3, 'home')
        const { block } = house
        for (let i = -3; i <= 3; i++) block(x + 7.82, 0.48, i * 2.7, 0.128, 1.42, 0.151, trim, 2)
        for (const y of [0.443, 0.94]) block(x + 7.82, y, 0, 0.091, 0.149, 16.56, trim, 2)
        house.finish()
      }
    }
  }
  // Split curb leaves the approaches and each marked bay open.
  for (const z of [-18, -14, -10, -6, -2, 2, 6, 10, 14, 18, 22])
    block(27.93, 0.085, z, 0.239, 0.226, 3.988, stone, 2)
  if (kind === 'rest') {
    // Timber picnic shelter, open on all sides towards the lake.
    for (const dir of [-1, 1]) {
      block(17.44 + dir * 1.43, 3.13, 0, 3.04, 0.174, 19.1, 0x36443f, 0, -dir * 0.254)
      for (const dz of [-8.7, 0, 8.7]) {
        const x = 17.44 + dir * 2.39
        cylinderAt(x, dz)
        block(x - dir * 0.43, 2.27, dz, 1.31, 0.148, 0.144, trim, 2, -dir * 0.77)
      }
    }
    function cylinderAt(x: number, z: number) {
      site.cylinder(x, 1.425, z, 0.242, 2.944, trim, 0)
      site.cylinder(x, 0.19, z, 0.429, 0.458, stone, 0)
      shadow(x, z, 1.76, 1.76)
    }
    for (const dz of [-8.7, 0, 8.7]) block(17.44, 2.719, dz, 5.49, 0.192, 0.204, trim)
    block(17.44, 3.53, 0, 0.224, 0.111, 19.21, metal)
    shadow(17.44, 0, 7.36, 21.5)
  }
  if (!gas) {
    for (let i = -1; i <= 1; i++) {
      const z = coffee ? -10.54 + i * 3.78 : i * 7.11,
        x = coffee ? 18.56 : 17.44
      shadow(x, z, 3.65, 3.23)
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
    { block, panel, cylinder, shadow, finish } = builder(chunk, r, s, x)
  cylinder(x, 1.392, -0.072, 0.078, 3.029, stone, 0)
  cylinder(x, 0.104, -0.072, 0.118, 0.24, metal, 0)
  for (const y of [2.16, 2.74]) cylinder(x, y, -0.072, 0.103, 0.057, metal)
  shadow(x, -0.072, 0.55, 0.53)
  for (const y of [2.16, 2.74]) {
    block(x, y, -0.055, 0.46, 0.045, 0.036, stone, 2)
    block(x, y, 0.052, 0.033, 0.033, 0.015, metal, 2, Math.PI / 4)
  }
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

import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { model } from './models'
import { tile } from './materials'
import { layer } from './windshield'
import { Instruments, screen } from './instruments'
import { random } from './route'

const pi = Math.PI
const vec = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const steel = 0x99978c,
  charcoal = 0x282929,
  black = 0x101213,
  ivory = 0xcac0a6,
  saddle = 0xe7be96
const polymer = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 })
const metal = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.29, metalness: 0.68 })
const amber = new T.MeshBasicMaterial({ vertexColors: true })
const vinyl = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.74,
  roughnessMap: tile('leather-r'),
  normalMap: tile('leather-n'),
  normalScale: new T.Vector2(0.48, 0.48),
})
const hide = new T.MeshStandardMaterial({
  vertexColors: true,
  map: tile('leather'),
  roughness: 0.78,
  roughnessMap: tile('leather-r'),
  normalMap: tile('leather-n'),
  normalScale: new T.Vector2(0.51, 0.51),
})
const walnut = new T.MeshStandardMaterial({
  vertexColors: true,
  map: tile('walnut'),
  normalMap: tile('walnut-n'),
  normalScale: new T.Vector2(0.33, 0.33),
  roughnessMap: tile('walnut-r'),
  roughness: 0.65,
})

// Cabin-local light falloff stays fixed to the windows when the player looks
// around. The exterior light and the instrument glow still vary with time.
for (const finish of [polymer, metal, vinyl, hide, walnut]) {
  finish.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 carP = cameraPosition - vViewPosition * mat3(viewMatrix);
      float across=abs(carP.x-.36);
      float front=1.-smoothstep(-.84,-.32,carP.z);
      float side=smoothstep(.22,.85,across);
      float skyDoor=smoothstep(-.73,-.22,carP.y+.09*side);
      float windowLight=mix(.29,1.,skyDoor)*(.55+.35*front+.23*side);
      float ledge=1.-smoothstep(-.335,-.244,carP.y);
      float brow=(1.-smoothstep(.15,.26,abs(carP.x-.015)))*front;
      float shade=1.-.56*brow*smoothstep(-.68,-.58,carP.z)*(1.-smoothstep(-.56,-.49,carP.z))*ledge;
      float sill=exp(-abs(carP.y+.305)*26.)*side;
      float footwell=1.-.64*(1.-smoothstep(-.94,-.66,carP.y))*front;
      float rimShadow=1.-.32*exp(-abs(length(carP.xy-vec2(.01,-.357))-.18)*22.)*front;
      float lower=1.-.38*exp(-abs(carP.y+.487)*32.)*front;
      float seatJoint=1.-.5*exp(-abs(carP.y+.62)*16.)*exp(-abs(carP.z-.082)*13.);
      outgoingLight*=vec3(1.,.955,.912)*windowLight*shade*footwell*rimShadow*lower*seatJoint*(1.-.4*sill);
      outgoingLight+=vec3(.025,.034,.046)*diffuseColor.rgb*skyDoor*side;
      #include <opaque_fragment>
    `
    )
  }
}

// Small, mostly flat droplets in tangent space. One tile is reused on the
// painted panels so wet highlights follow the car, even when looking sideways.
function enamel() {
  const rng = random(115),
    size = 256,
    pixels = new Uint8Array(size * size * 4)
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = pixels[i + 1] = 128
    pixels[i + 2] = pixels[i + 3] = 255
  }
  for (let i = 0; i < 610; i++) {
    const x = rng() * size,
      y = rng() * size,
      r = 0.85 + 2.6 * rng() ** 4
    for (let b = Math.floor(y - r); b <= y + r; b++)
      for (let a = Math.floor(x - r); a <= x + r; a++) {
        const u = (a - x) / r,
          v = (b - y) / r,
          d = u * u + v * v
        if (d > 1) continue
        const p = 4 * (((b + size) % size) * size + ((a + size) % size))
        pixels[p] = 128 + u * 100
        pixels[p + 1] = 128 + v * 100
        pixels[p + 2] = 128 + 127 * Math.sqrt(1 - d * 0.62)
      }
  }
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(4, 3)
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return new T.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.6,
    roughness: 0.36,
    clearcoat: 1,
    clearcoatNormalMap: map,
  })
}
// Dimensions in metres, relative to the driver's eye. Merge by finish only after
// shaping the geometry, so there is no per-frame draw call for each slat or stud.
class Shell {
  parts = new Map<T.Material, T.BufferGeometry[]>()
  put(
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    color: number,
    finish: T.Material = polymer,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    if (g.index) g = g.toNonIndexed()
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    const p = g.attributes.position
    const rgb = new Float32Array(p.count * 3)
    const c = new T.Color(color)
    for (let i = 0; i < p.count; i++) {
      const py = p.getY(i),
        pz = p.getZ(i)
      let a = finish === amber ? 1 : T.MathUtils.clamp(1.12 + py * 0.78, 0.32, 1)
      if (finish === hide && py < -0.1) {
        // Occlusion across the seat pleats and between the cushion and backrest.
        const seam = pz < 0.45 ? 0.09 : 1.09
        const gap = Math.hypot((py + 0.62) * 0.78, pz - seam)
        a *= 1 - 0.62 * Math.exp(-10 * gap)
        a *= 0.68 + 0.32 * Math.max(0, g.attributes.normal.getY(i), g.attributes.normal.getZ(i) * -1)
      }
      rgb[3 * i] = c.r * a
      rgb[3 * i + 1] = c.g * a
      rgb[3 * i + 2] = c.b * a
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    if (!this.parts.has(finish)) this.parts.set(finish, [])
    this.parts.get(finish)!.push(g)
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    r = 0,
    mat: T.Material = polymer,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    const g = r ? new RoundedBoxGeometry(w, h, d, r > 0.022 ? 2 : 1, r) : new T.BoxGeometry(w, h, d)
    // Keep the figured veneer running along the door and dash.
    if (mat === walnut) {
      const uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) {
        const a = uv.getX(i),
          b = uv.getY(i)
        uv.setXY(i, b * h + 0.44, a * Math.max(w, d))
      }
    }
    this.put(g, x, y, z, color, mat, rx, ry, rz)
  }
  knob(x: number, y: number, z: number, r: number, d: number, c: number, mat: T.Material = polymer) {
    this.put(new T.CylinderGeometry(r, r * 1.04, d, 32), x, y, z, c, mat, pi / 2)
  }
  bar(a: T.Vector3, b: T.Vector3, r: number, c: number, mat: T.Material = polymer, r2 = r) {
    const g = new T.CylinderGeometry(r2, r, b.distanceTo(a), 12)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(vec(0, 1, 0), b.clone().sub(a).normalize()))
    const mid = a.clone().lerp(b, 0.5)
    this.put(g, mid.x, mid.y, mid.z, c, mat)
  }
  bake(parent: T.Object3D) {
    for (const [mat, parts] of this.parts) {
      const mesh = new T.Mesh(mergeGeometries(parts), mat)
      parent.add(mesh)
      for (const g of parts) g.dispose()
    }
    this.parts.clear()
  }
}

function panel(
  parent: T.Object3D,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  rx = 0,
  ry = 0
) {
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h), mat)
  mesh.position.set(x, y, z)
  mesh.rotation.set(rx, ry, 0, 'YXZ')
  parent.add(mesh)
  return mesh
}

function lettering(
  parent: T.Object3D,
  words: string[],
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  rx = 0
) {
  const g = layer(768, Math.round((768 * h) / w))
  g.fillStyle = '#ded1b1'
  g.font = 'bold ' + g.canvas.height * 0.69 + 'px Arial'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  words.forEach((v, i) =>
    g.fillText(v, (768 * (i + 0.5)) / words.length, g.canvas.height * 0.52, 700 / words.length)
  )
  const mat = screen(g)
  mat.transparent = true
  mat.opacity = 0.76
  return panel(parent, mat, x, y, z, w, h, rx)
}

function vent(b: Shell, x: number, y: number, z: number, w: number, h: number) {
  b.box(x, y, z, w, h, 0.014, 0x535657, 0.006, metal)
  b.box(x, y, z + 0.004, w - 0.005, h - 0.005, 0.012, black, 0.004)
  for (let i = -2; i <= 2; i++) b.box(x + i * w * 0.165, y, z + 0.011, 0.002, h - 0.009, 0.005, charcoal)
  for (let i = -2; i <= 2; i++)
    b.box(x, y + i * h * 0.16, z + 0.014, w - 0.009, 0.0023, 0.009, 0x373738, 0, polymer, -0.28)
  b.box(x - 0.015, y, z + 0.019, 0.021, 0.009, 0.009, black, 0.002)
  b.box(x - 0.015, y + 0.001, z + 0.024, 0.017, 0.002, 0.001, steel, 0, metal)
}
function dashboard(b: Shell, parent: T.Object3D, ins: Instruments) {
  b.box(0.36, -0.448, -0.856, 1.58, 0.366, 0.404, 0x2a2928, 0.038, vinyl)
  parent.add(new T.Mesh(model('dash'), vinyl), new T.Mesh(model('knob'), walnut))
  b.box(0.36, -0.46, -0.651, 1.548, 0.061, 0.035, 0x161719, 0.008)
  b.box(0.36, -0.454, -0.63, 1.548, 0.036, 0.012, 0xf2a566, 0.002, walnut)
  b.box(0.36, -0.434, -0.625, 1.546, 0.002, 0.005, steel, 0, metal)
  b.box(0.36, -0.475, -0.628, 1.548, 0.003, 0.006, 0x846e53, 0, metal)
  for (const x of [-0.01, 0.726]) {
    b.box(x, -0.245, -0.919, 0.509, 0.007, 0.063, black, 0.003)
    for (let i = -2; i <= 2; i++) b.box(x, -0.241, -0.919 + i * 0.011, 0.498, 0.003, 0.004, 0x313434)
  }
  // Instrument binnacle, recessed faces and padded brow.
  b.box(0.015, -0.324, -0.755, 0.459, 0.209, 0.269, 0x191b1d, 0.029, vinyl)
  // Stitched brow with a rolled edge above the instrument lenses.
  b.bar(vec(-0.179, -0.23, -0.619), vec(0.209, -0.23, -0.619), 0.004, 0x35312b, vinyl)
  for (let i = 0; i < 42; i++) b.box(-0.172 + i * 0.0091, -0.229, -0.615, 0.0055, 0.0011, 0.001, 0xb09876)
  b.box(0.015, -0.32, -0.612, 0.426, 0.184, 0.023, 0x101112, 0.01)
  panel(parent, ins.cluster, 0.015, -0.323, -0.591, 0.389, 0.159, -0.095)
  for (const x of [-0.088, 0.118]) {
    b.put(new T.TorusGeometry(0.074, 0.0026, 8, 64), x, -0.323, -0.587, 0x827a6a, metal, -0.095)
  }
  vent(b, -0.303, -0.348, -0.644, 0.137, 0.09)
  for (const i of [-1, 1]) {
    b.knob(-0.336 + i * 0.028, -0.414, -0.637, 0.011, 0.029, black)
    b.box(-0.336 + i * 0.028, -0.411, -0.621, 0.002, 0.008, 0.001, ivory)
  }

  // The stereo is above the climate controls, next to the instruments.
  b.box(0.375, -0.335, -0.708, 0.271, 0.194, 0.204, 0x242525, 0.013, vinyl)
  b.box(0.375, -0.301, -0.6, 0.256, 0.087, 0.019, 0x777368, 0.005, metal)
  b.box(0.375, -0.301, -0.588, 0.25, 0.082, 0.009, black, 0.004)
  b.box(0.375, -0.29, -0.583, 0.166, 0.046, 0.006, 0x473e34, 0.003)
  panel(parent, ins.stereo, 0.375, -0.29, -0.578, 0.159, 0.039)
  for (const x of [0.274, 0.476]) {
    b.knob(x, -0.296, -0.583, 0.018, 0.012, 0xaaa79c, metal)
    b.knob(x, -0.296, -0.573, 0.016, 0.02, 0x252525)
    for (let j = 0; j < 20; j++) {
      const a = (j * pi) / 10
      b.box(
        x + 0.016 * Math.sin(a),
        -0.296 + 0.016 * Math.cos(a),
        -0.573,
        0.0011,
        0.0016,
        0.017,
        0x51534f,
        0,
        polymer,
        0,
        0,
        -a
      )
    }
    b.knob(x, -0.296, -0.562, 0.013, 0.003, 0x383936)
    b.box(x, -0.286, -0.559, 0.0015, 0.008, 0.003, 0xffd49c, 0, amber)
  }
  for (let i = -3; i <= 3; i++) b.box(0.375 + i * 0.023, -0.327, -0.578, 0.021, 0.015, 0.013, 0x373839, 0.002)
  lettering(parent, ['1', '2', '3', '4', '5', '6', '7'], 0.375, -0.327, -0.57, 0.161, 0.011)
  lettering(parent, ['VOL', '', '', '', 'TUNE'], 0.375, -0.327, -0.576, 0.25, 0.009)
  vent(b, 0.312, -0.386, -0.599, 0.119, 0.068)
  vent(b, 0.438, -0.386, -0.599, 0.119, 0.068)
  b.box(0.375, -0.584, -0.659, 0.282, 0.223, 0.181, 0x202122, 0.016, vinyl)
  b.box(0.375, -0.538, -0.567, 0.262, 0.074, 0.015, black, 0.005)
  for (let i = -3; i <= 3; i++) {
    const x = 0.375 + i * 0.034
    b.box(x, -0.537, -0.555, 0.029, 0.053, 0.019, i === 3 ? 0xad3f27 : 0x343434, 0.004, polymer, -0.14)
    b.box(
      x,
      -0.522,
      -0.543,
      0.013,
      0.003,
      0.002,
      i === 3 ? 0xf28054 : i === -2 ? 0xa0dc99 : 0x686863,
      0.001,
      amber
    )
  }
  lettering(parent, ['AC', 'FOG', 'DEF', 'AIR', 'HEAT', 'FAN', '△'], 0.375, -0.546, -0.542, 0.238, 0.012)
  for (const k of [-1, 0, 1]) {
    const x = 0.375 + k * 0.081
    b.knob(x, -0.626, -0.558, 0.034, 0.027, 0x101112)
    b.knob(x, -0.626, -0.538, 0.026, 0.023, 0x51514c, metal)
    b.knob(x, -0.626, -0.525, 0.024, 0.01, charcoal)
    b.box(x, -0.611, -0.519, 0.003, 0.013, 0.002, ivory)
    for (let j = -5; j <= 5; j++)
      b.box(
        x + 0.03 * Math.sin(j * 0.38),
        -0.626 + 0.03 * Math.cos(j * 0.38),
        -0.543,
        0.002,
        0.004,
        0.002,
        k === -1 ? (j > 0 ? 0xcf6437 : 0x58889e) : 0xb8a885,
        0,
        amber,
        0,
        0,
        -j * 0.38
      )
  }
  b.box(0.756, -0.361, -0.646, 0.457, 0.139, 0.029, 0x101112, 0.012)
  b.box(0.756, -0.361, -0.628, 0.448, 0.13, 0.021, 0x383734, 0.01, vinyl)
  b.knob(0.756, -0.353, -0.615, 0.019, 0.012, black)
  b.knob(0.756, -0.353, -0.607, 0.011, 0.006, steel, metal)
  b.box(0.756, -0.353, -0.603, 0.002, 0.012, 0.002, black)
  vent(b, 1.055, -0.353, -0.642, 0.111, 0.103)
  lettering(parent, ['O R E G O N'], 0.907, -0.454, -0.622, 0.098, 0.013)
}

function steering(parent: T.Object3D, b: Shell) {
  const wheel = new T.Group()
  wheel.position.set(0.006, -0.362, -0.465)
  wheel.rotation.x = -0.4
  parent.add(wheel)
  const turn = new T.Group()
  wheel.add(turn)
  turn.add(new T.Mesh(model('rim'), vinyl), new T.Mesh(model('brightwork'), metal))
  for (const sign of [-1, 1]) {
    b.bar(vec(0, -0.389, -0.553), vec(sign * 0.224, -0.325, -0.542), 0.008, black)
    b.bar(vec(sign * 0.161, -0.344, -0.545), vec(sign * 0.231, -0.323, -0.542), 0.015, 0x222323)
    for (let j = 0; j < 4; j++)
      b.bar(
        vec(sign * (0.21 - j * 0.006), -0.329 - j * 0.0018, -0.543),
        vec(sign * (0.212 - j * 0.006), -0.328 - j * 0.0018, -0.543),
        0.0155,
        0x626461
      )
  }
  b.bar(vec(0, -0.355, -0.45), vec(0, -0.469, -0.68), 0.065, black)
  return turn
}

function seats(b: Shell, scene: T.Scene) {
  const seat = new T.InstancedMesh(model('cushion'), hide, 4)
  const frame = new T.Matrix4()
  let i = 0
  for (const z of [0.08, 1.08])
    for (const x of [0, 0.72]) {
      seat.setMatrixAt(i++, frame.makeTranslation(x, 0, z))
      const side = x === 0 ? 1 : -1
      b.box(x + side * 0.278, -0.602, z, 0.039, 0.096, 0.066, black, 0.012)
      b.box(x + side * 0.278, -0.552, z, 0.025, 0.009, 0.048, 0xc04327, 0.003)
    }
  scene.add(seat)
  b.box(0.36, -0.406, 1.21, 0.25, 0.6, 0.158, saddle, 0.026, hide, 0.17)
  b.box(0.36, -0.712, 0.956, 0.25, 0.154, 0.567, saddle, 0.033, hide)
  b.box(0.36, -0.635, -0.002, 0.165, 0.188, 0.814, 0x222120, 0.025)
  b.box(0.36, -0.494, 0.086, 0.165, 0.16, 0.437, 0x222120, 0.021, vinyl)
  b.box(0.36, -0.409, 0.119, 0.172, 0.074, 0.34, saddle, 0.031, hide)
  b.box(0.36, -0.592, -0.371, 0.206, 0.192, 0.299, 0x232524, 0.025, vinyl)
  b.box(0.36, -0.496, -0.371, 0.158, 0.014, 0.235, 0xb97f51, 0.005, walnut)
  b.box(0.36, -0.488, -0.371, 0.104, 0.013, 0.193, steel, 0.005, metal)
  b.box(0.36, -0.483, -0.371, 0.098, 0.009, 0.182, black, 0.004)
  // Hinged pedal arms are separate batches, with transverse rubber treads.
  return [-0.079, 0.062].map((x, i) => {
    const assembly = new T.Group(),
      pad = new Shell()
    assembly.position.set(x, -0.711, -0.821)
    pad.bar(vec(0, 0, 0), vec(0, -0.218, 0.068), 0.012, 0x373738)
    const w = i ? 0.063 : 0.115
    pad.box(0, -0.221, 0.067, w, i ? 0.133 : 0.088, 0.023, black, 0.009, polymer, -0.4)
    for (let j = -3; j <= 3; j++) {
      const y = j * (i ? 0.014 : 0.009)
      pad.box(0, -0.216 + y, 0.079 - 0.42 * y, w - 0.011, 0.004, 0.006, 0x444646, 0, polymer, -0.4)
    }
    pad.bake(assembly)
    scene.add(assembly)
    return assembly
  })
}

function trim(b: Shell, paint: T.MeshPhysicalMaterial, scene: T.Scene) {
  b.box(0.36, -1.07, 0.399, 1.655, 0.104, 3.012, 0x282625, 0.01)
  for (const x of [0, 0.72]) {
    b.box(x, -1.005, -0.557, 0.53, 0.024, 0.809, 0x161716, 0.01, vinyl)
    for (let i = -9; i <= 9; i++) b.box(x + i * 0.025, -0.991, -0.557, 0.018, 0.006, 0.74, 0x252420, 0.002)
    for (const z of [0.08, 1.08]) b.box(x, -0.895, z - 0.11, 0.46, 0.232, 0.478, 0x171717, 0.017)
  }
  b.box(0.36, 0.347, 0.666, 1.62, 0.077, 2.699, 0x978c7a, 0.031, vinyl)
  b.box(0.36, -0.67, 1.976, 1.62, 0.844, 0.104, 0x20201f, 0.018)
  b.box(0.36, 0.284, 1.943, 1.56, 0.091, 0.092, 0x6a6255, 0.02)
  b.box(0.36, -0.281, 1.916, 1.59, 0.074, 0.154, charcoal, 0.012)
  b.box(0.36, 0.312, -0.594, 1.57, 0.087, 0.144, 0x665c4d, 0.031)
  b.box(0.36, 0.297, 0.337, 0.207, 0.04, 0.131, 0x453e37, 0.014)
  b.box(0.36, 0.281, 0.337, 0.161, 0.015, 0.086, 0xd4c19e, 0.006)
  for (const x of [0, 0.72]) {
    b.box(x, 0.275, -0.451, 0.569, 0.045, 0.244, 0x746958, 0.018, vinyl, 0.106)
    b.bar(vec(x - 0.213, 0.25, -0.562), vec(x + 0.213, 0.25, -0.562), 0.005, 0xaaa18e)
  }
  for (const side of [-1, 1]) {
    const x = 0.36 + 0.8 * side
    b.box(x, -0.67, 0.445, 0.113, 0.84, 3.01, 0x302d28, 0.033, vinyl)
    b.box(x - side * 0.026, -0.267, 0.445, 0.128, 0.066, 2.98, 0x282b2a, 0.026, vinyl)
    b.box(x, 0.267, 0.681, 0.132, 0.115, 2.67, 0x7d7262, 0.034, vinyl)
    // Retractor, webbing, slotted upper guide and hanging latch plate.
    for (const z of [0.29, 1.29]) {
      const pillar = x - 0.113 * side
      b.box(pillar, -0.33, z, 0.009, 0.87, 0.048, 0x302a25, 0.003, vinyl)
      for (const q of [-1, 1])
        b.box(pillar - 0.005 * side, -0.33, z + q * 0.02, 0.002, 0.85, 0.0017, 0x6a5846)
      b.box(pillar, 0.093, z, 0.046, 0.039, 0.096, 0x282724, 0.009)
      b.box(pillar - 0.022 * side, 0.091, z, 0.009, 0.014, 0.056, black, 0.004)
      b.box(pillar - 0.013 * side, -0.149, z, 0.023, 0.058, 0.068, charcoal, 0.009)
      b.box(pillar - 0.013 * side, -0.195, z, 0.005, 0.041, 0.032, steel, 0.002, metal)
      b.box(pillar - 0.016 * side, -0.199, z, 0.002, 0.013, 0.017, black)
    }
    // A-pillars taper toward the roof and the side window seal follows the slope.
    b.bar(vec(x, -0.315, -1.07), vec(x - side * 0.046, 0.31, -0.584), 0.061, 0x302f2b, vinyl, 0.042)
    b.bar(
      vec(x - side * 0.036, -0.289, -1.059),
      vec(x - side * 0.077, 0.286, -0.591),
      0.04,
      0x796f5f,
      vinyl,
      0.028
    )
    b.bar(vec(x, -0.246, -0.945), vec(x - side * 0.037, 0.263, -0.532), 0.011, black)
    for (const z of [0.287, 1.283, 1.941]) {
      b.box(x, -0.002, z, 0.104, 0.617, 0.131, 0x39362f, 0.023, vinyl)
      b.box(x - side * 0.039, -0.002, z, 0.056, 0.61, 0.094, 0x897d6b, 0.02)
    }
    for (const z of [-0.36, 0.782]) {
      const len = z < 0 ? 1.13 : 0.847
      b.box(x - side * 0.06, -0.636, z, 0.033, 0.591, len, 0x181818, 0.016)
      // Mirror the merged door shell, including pull, speaker and armrest.
      const card = new T.Mesh(model('door'), vinyl)
      card.scale.set(-side, 1, len / 0.84)
      card.position.set(x, 0, z)
      card.add(new T.Mesh(model('latch'), metal))
      scene.add(card)
      b.box(x - side * 0.079, -0.33, z, 0.032, 0.05, len, 0xf1ad67, 0.005, walnut)
      b.box(x - side * 0.091, -0.357, z, 0.008, 0.004, len, steel, 0, metal)
      b.box(x - side * 0.163, -0.544, z + 0.121, 0.057, 0.014, 0.196, black, 0.006)
      for (let j = 0; j < 3; j++) {
        const at = z + 0.062 + 0.055 * j
        b.box(x - side * 0.164, -0.535, at, 0.042, 0.016, 0.044, 0x353435, 0.004, polymer, -0.15)
        b.box(x - side * 0.164, -0.526, at - 0.008, 0.018, 0.002, 0.003, 0xe6cc9a, 0.001, amber)
      }
      b.box(x - side * 0.131, -0.813, z + 0.125, 0.099, 0.156, len * 0.47, 0x201e1c, 0.019, vinyl)
      b.box(x - side * 0.136, -0.736, z + 0.125, 0.073, 0.012, len * 0.405, 0x0d0e0e, 0.006)
      b.bar(
        vec(x - side * 0.047, -0.286, z + len * 0.39),
        vec(x - side * 0.047, -0.209, z + len * 0.39),
        0.006,
        black
      )
      b.bar(
        vec(x - side * 0.047, -0.211, z + len * 0.39),
        vec(x - side * 0.047, -0.198, z + len * 0.39),
        0.009,
        0x848786,
        metal
      )
      b.bar(vec(x - side * 0.135, 0.22, z - 0.123), vec(x - side * 0.135, 0.22, z + 0.12), 0.014, 0x79705e)
    }
  }
  // Painted nose, bonnet seams, heater grille and the lower windscreen seal.
  b.box(0.36, -0.316, -1.59, 1.633, 0.102, 1.196, 0x503832, 0.036, paint, 0.057)
  for (const sign of [-1, 1]) {
    b.box(0.36 + sign * 0.684, -0.266, -1.6, 0.005, 0.004, 1.098, 0x15201c, 0, metal, 0.057)
    b.box(0.36 + sign * 0.566, -0.273, -1.6, 0.12, 0.021, 1.08, 0x503832, 0.01, paint, 0.057, 0, 0.041 * sign)
    b.box(0.36 + sign * 0.42, -0.237, -1.173, 0.031, 0.013, 0.025, 0x181a1a, 0.006)
  }
  b.box(0.36, -0.238, -1.037, 1.59, 0.032, 0.075, 0x141616, 0.01)
  b.box(0.36, -0.655, -0.989, 1.618, 0.784, 0.074, black)
}

function coffee(parent: T.Object3D) {
  const b = new Shell(),
    group = new T.Group()
  group.position.set(0.584, -0.635, -0.514)
  b.put(new T.CylinderGeometry(0.048, 0.036, 0.158, 36), 0, 0.087, 0, 0xf1daba)
  b.put(new T.CylinderGeometry(0.046, 0.041, 0.07, 36), 0, 0.091, 0, 0x935e36)
  b.put(new T.CylinderGeometry(0.051, 0.052, 0.016, 36), 0, 0.17, 0, 0x151514)
  b.put(new T.CylinderGeometry(0.047, 0.048, 0.011, 36), 0, 0.182, 0, 0x373431)
  b.put(new T.CylinderGeometry(0.054, 0.052, 0.065, 36), 0, 0.024, 0, 0x242425)
  b.box(0, 0.01, -0.081, 0.11, 0.04, 0.121, charcoal, 0.008)
  b.bake(group)
  lettering(group, ['P I N E'], 0, 0.092, 0.047, 0.061, 0.014)
  group.rotation.y = -0.68
  parent.add(group)
  return group
}

export function buildInterior(scene: T.Scene, instruments: Instruments, rear: T.Texture) {
  const shell = new Shell()
  const paint = enamel()
  dashboard(shell, scene, instruments)
  const wheel = steering(scene, shell)
  const pedals = seats(shell, scene)
  trim(shell, paint, scene)
  const cup = coffee(scene)
  const reflection = new T.MeshBasicMaterial({ map: rear, color: 0xe1e6e2 })
  const smoked = new T.MeshStandardMaterial({ color: 0xb8c3c4, metalness: 0.88, roughness: 0.26 })
  const mirrors: T.Mesh[] = []
  function mirror(x: number, y: number, z: number, w: number, h: number, ry: number) {
    shell.box(x, y, z, w + 0.022, h + 0.019, 0.033, 0x191b1a, 0.013, vinyl, 0, ry)
    const m = panel(scene, reflection, x + Math.sin(ry) * 0.018, y, z + Math.cos(ry) * 0.018, w, h, 0, ry)
    const uv = m.geometry.attributes.uv
    const width = Math.min(1, w / h / 3.5)
    const center = 0.5 - Math.sign(x - 0.36) * (1 - width) * 0.45
    for (let i = 0; i < uv.count; i++) uv.setX(i, center + (0.5 - uv.getX(i)) * width)
    mirrors.push(m)
  }
  shell.bar(vec(0.36, 0.289, -0.59), vec(0.36, 0.184, -0.521), 0.013, black)
  mirror(0.36, 0.172, -0.521, 0.245, 0.068, -0.32)
  for (const sign of [-1, 1]) {
    const x = 0.36 + 0.896 * sign
    shell.bar(vec(0.36 + 0.8 * sign, -0.237, -0.738), vec(x, -0.16, -0.685), 0.022, black)
    mirror(x, -0.153, -0.68, 0.161, 0.1, -sign * 0.38)
  }
  shell.bake(scene)

  const side = layer(640, 384),
    rng = random(657)
  side.fillStyle = '#1533381d'
  side.fillRect(0, 0, 640, 384)
  for (let i = 0; i < 770; i++) {
    const x = rng() * 640,
      y = rng() * 384,
      r = 0.35 + rng() ** 4 * 2.7
    side.fillStyle = '#040d1344'
    side.beginPath()
    side.ellipse(x, y, r, r * 1.22, 0, 0, 2 * pi)
    side.fill()
    side.fillStyle = '#d7edff9f'
    side.fillRect(x - r * 0.5, y + r * 0.48, r, 0.74)
  }
  const beads = screen(side)
  beads.transparent = true
  beads.depthWrite = false
  for (const sign of [-1, 1])
    for (const [z, len] of [
      [-0.36, 1.19],
      [0.77, 0.92],
      [1.61, 0.585],
    ]) {
      panel(scene, beads, 0.36 + sign * 0.815, 0, z, len, 0.55, 0, (-sign * pi) / 2)
    }
  panel(scene, beads, 0.36, 0, 1.965, 1.53, 0.55, 0, pi)
  return { pedals, wheel, paint, cup, beads, mirrors, reflection, smoked }
}

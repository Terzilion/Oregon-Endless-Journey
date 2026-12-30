import * as T from 'three'
import { L, random, type Route } from './route'
import type { Data, Instance } from './generate'
import { Batch, type Chunk } from './world'
import { common, pine, tile, uni } from './materials'
import atlasURL from './art/forest-atlas.webp'
import fernURL from './art/forest-fern.webp'
import fernMesh from './art/forest-fern.json'

const loader = new T.TextureLoader()
function texture(url: string) {
  const map = loader.load(url)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
const atlas = texture(atlasURL)

// All geometry and textures are shared across chunks. Only the instance
// buffers belong to the streaming groups.
function geometry(xyz: number[], uv: number[], index: number[]) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  return geo
}
const fern = geometry(fernMesh.position, fernMesh.uv, fernMesh.index)
const crown = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0)
function sprays() {
  const rand = random(148)
  const xyz: number[] = [],
    uv: number[] = [],
    index: number[] = []
  // Two tilted surfaces per bough keep the tips visible from underneath.
  for (let j = 0; j < 42; j++) {
    const t = (j + rand()) / 42,
      y = 0.09 + t * 0.86,
      length = (0.36 + rand() * 0.23) * (1 - 0.88 * t ** 1.65),
      angle = j * 2.4 + rand() * 0.95,
      dx = Math.cos(angle),
      dz = Math.sin(angle),
      drop = (rand() * 0.053 - 0.048 + 0.036 * t) * (1 - 0.4 * t),
      tile = rand() > 0.51 ? 288 : 0
    for (const tilt of [0.6 + rand() * 0.78, -rand() * 0.57]) {
      const base = xyz.length / 3
      for (const tip of [0, 1])
        for (const k of [0, 1]) {
          const offset = (k - 0.635) * length * 0.43
          const across = Math.cos(tilt) * offset
          xyz.push(
            dx * length * tip - dz * across,
            y + drop * tip + Math.sin(tilt) * offset * 0.32,
            dz * length * tip + dx * across
          )
          uv.push(0.004 + 0.992 * tip, 1 - (tile + 4 + (1 - k) * 280) / 1024)
        }
      index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
    }
  }
  return geometry(xyz, uv, index)
}
const boughs = sprays()
const tufts = geometry(
  [
    -0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0.12, 0.5, 1, 0.12, 0, 0, -0.5, 0, 0, 0.5, -0.13, 0.94, -0.5, -0.13, 0.94,
    0.5,
  ],
  [0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 1],
  [0, 1, 2, 1, 2, 3, 4, 5, 6, 5, 6, 7]
)
const foliageVertex = `
  uniform float clock, mirrorPass, phaseZ, rain, cloud;
  uniform vec3 sunlight;
  varying vec2 st;
  varying vec3 wp;
  varying vec3 leafLight;
  varying float cutoff;
  varying float close;
  void main(){
    vec3 base=(modelMatrix*instanceMatrix[3]).xyz;
    vec3 v=cameraPosition-base;
    float d=length(v);
    vec3 pos=position;
    float tint=instanceColor.g;
    float lift=max(instanceColor.b,0.)*(1.-smoothstep(46.,75.,d))*(1.-abs(mirrorPass));
    float exposure=.72+.47*tint;
    float gust=sin(base.x*.065+(phaseZ-base.z)*.06135923+clock*.61);
    float sway=sin(clock*1.35+base.x*.23+tint*8.)*(.54+.33*gust+rain*.88);
    cutoff=.29;
    close=0.;
    st=uv;
    #ifdef CROWN
      float variant=floor(instanceColor.r*3.999);
      float center=variant<.5?.529:variant<1.5?.508:variant<2.5?.49:.51;
      close=step(0.,instanceColor.b)*(1.-smoothstep(27.,64.,d))*(1.-abs(mirrorPass));
      float width=length(instanceMatrix[0].xyz);
      vec2 right=normalize(vec2(v.z,-v.x));
      wp=base;
      wp.xz+=right*(uv.x-center)*width*(1.-close*.47);
      wp.y+=(lift+(1.-lift)*uv.y)*instanceMatrix[1].y;
      wp.x+=sway*uv.y*uv.y*.075;
      st.x=(variant+.012+uv.x*.976)*.25;
      cutoff=mix(.53,.235,smoothstep(14.,180.,d));
      leafLight=vec3(.64,.79,.78)*exposure*(.58+uv.y*.68);
    #else
      #ifdef BRANCH
        pos.y=lift+(1.-lift)*pos.y;
        pos.x+=uv.x*sway*.006;
        pos.xz*=1.-smoothstep(37.,64.,d);
        exposure*=.59+.47*uv.x+.27*position.y;
        leafLight=vec3(.64,.80,.78)*exposure;
      #endif
      #ifdef BRUSH
        float kind=instanceColor.r;
        st=vec2((kind+.014+uv.x*.972)/3.,.006+uv.y*.418);
        pos*=1.-smoothstep(49.,81.,d);
        pos.x+=sway*.033*pos.y;
        leafLight=vec3(.87,.91,.85)*exposure*(.35+.86*uv.y);
        cutoff=.32-.18*smoothstep(9.,53.,d);
      #endif
      #ifdef FERN
        pos*=1.-smoothstep(22.,38.,d);
        pos.x+=sway*pos.y*.031;
        leafLight=vec3(.98,1.08,.88)*exposure*(.51+position.y*1.94+length(position.xz)*.74);
        cutoff=.29-.14*smoothstep(5.,30.,d);
      #endif
      wp=(modelMatrix*instanceMatrix*vec4(pos,1.)).xyz;
    #endif
    // Dry tips, blue-green mature boughs and transmitted afternoon sun.
    vec3 season=mix(vec3(.82,.93,.97),vec3(1.17,1.06,.81),smoothstep(.21,.89,tint));
    float againstSun=max(0.,dot(normalize(-v),sunlight));
    leafLight*=season*(1.+.27*againstSun*againstSun*(1.-cloud)*uv.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }
`
const air = `
  vec3 atmosphere(vec3 rgb,vec3 p){
    vec3 v=p-cameraPosition;
    return passColor(mix(rgb,fogColor(v),fogg(v)));
  }
`
function foliage(kind: string, map: T.Texture) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    defines: { [kind]: 1 },
    uniforms: { ...uni, foliageMap: { value: map } },
    vertexShader: foliageVertex,
    fragmentShader:
      common +
      air +
      `
    varying vec2 st;
    varying vec3 wp;
    varying vec3 leafLight;
    varying float cutoff;
    varying float close;
    uniform sampler2D foliageMap;
    void main(){
      vec4 c=texture2D(foliageMap,st);
      // The cylindrical stem replaces the flat trunk at close range.
      float edge=cutoff+close*(1.-smoothstep(.055,.18,st.y))*.92;
      float coverage=smoothstep(edge-.12,edge+.16,c.a);
      if(coverage<.5)discard;
      vec3 rgb=pow(c.rgb,vec3(.455));
      float lum=dot(rgb,vec3(.23,.66,.11));
      rgb=mix(rgb,vec3(lum),.23)*leafLight;
      rgb*=vec3(.95,.995,1.04)*(daylight+.055)*(1.-wet*.09)+lamp(wp)*vec3(.61,.51,.36);
      rgb+=daylight*vec3(.004,.012,.014);
      gl_FragColor=vec4(atmosphere(rgb,wp),1.);
    }`,
  })
}
const canopy = foliage('CROWN', pine)
const branches = foliage('BRANCH', atlas)
const brush = foliage('BRUSH', atlas)
const fronds = foliage('FERN', texture(fernURL))

// Short extra rings flare into buttresses at the foot of the trunk.
const stem = new T.LatheGeometry(
  [
    [1.55, -0.04],
    [1.44, 0.012],
    [1.08, 0.044],
    [0.91, 0.16],
    [0.28, 1],
  ].map(([r, y]) => new T.Vector2(r, y)),
  10
)
const trunk = stem.attributes.position
for (let i = 0; i < trunk.count; i++) {
  const x = trunk.getX(i),
    z = trunk.getZ(i)
  const flare = 1 + 0.21 * Math.cos(5 * Math.atan2(x, z)) * Math.max(0, 1 - trunk.getY(i) * 14)
  trunk.setXYZ(i, x * flare, trunk.getY(i), z * flare)
}
stem.computeVertexNormals()
const bark = new T.ShaderMaterial({
  uniforms: {
    ...uni,
    barkMap: { value: tile('bark') },
    normals: { value: tile('bark-n') },
    surface: { value: tile('bark-p') },
  },
  vertexShader: `
    varying vec2 st;
    varying vec3 wp, radial;
    varying float height, tint;
    void main(){
      radial=normalize(mat3(instanceMatrix)*vec3(normal.x,0.,normal.z));
      tint=instanceColor.g;
      height=position.y*instanceMatrix[1].y;
      st=vec2(uv.x,height*.53)+instanceColor.rg;
      vec3 pos=position;
      pos.xz*=1.-smoothstep(55.,82.,length((modelMatrix*instanceMatrix[3]).xyz-cameraPosition));
      wp=(modelMatrix*instanceMatrix*vec4(pos,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    }`,
  fragmentShader:
    common +
    air +
    `
    varying vec2 st;
    varying vec3 wp, radial;
    varying float height, tint;
    uniform sampler2D barkMap, normals, surface;
    void main(){
      vec3 orm=texture2D(surface,st).rgb;
      vec3 tangent=texture2D(normals,st).rgb*2.-1.;
      vec3 up=vec3(0.,1.,0.);
      vec3 N=normalize(radial*tangent.z+cross(up,radial)*tangent.x+up*tangent.y);
      vec3 rgb=pow(texture2D(barkMap,st).rgb,vec3(.455));
      float moss=smoothstep(.26,.65,orm.b)*(1.-smoothstep(.15,1.4+tint*3.,height));
      rgb=mix(rgb,rgb.g*vec3(.62,.85,.39),moss*.87);
      float lit=.55+.27*tint+(.31-cloud*.12)*dot(N,sunlight);
      rgb*=lit*(.64+.36*orm.r)*(.54+.46*smoothstep(.19,1.9,height));
      rgb*=daylight*(1.-.25*wet)+.05+lamp(wp)*.63;
      rgb+=vec3(.07,.08,.09)*(1.-orm.g)*wet*daylight;
      gl_FragColor=vec4(atmosphere(rgb,wp),1.);
    }`,
})

// A single cutout per tree suffices for the sun map even on high settings.
Object.assign(canopy, { map: pine, alphaTest: 0.44 })
const depth = new T.MeshDepthMaterial({ map: pine, alphaTest: 0.44, depthPacking: T.RGBADepthPacking })
depth.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <uv_vertex>',
    '#include <uv_vertex>\n vMapUv.x=(floor(instanceColor.r*3.999)+.012+uv.x*.976)*.25;'
  )
}

// Keep detailed meshes in short sections; avoid submitting the whole 144 m
// chunk's worth of fronds or branches to the reflection and shadow passes.
function detail(chunk: Chunk, list: Instance[], mat: T.Material, geo: T.BufferGeometry, distance: number) {
  const color = new T.Color()
  for (let start = 0; start < L; start += 48) {
    const group = list.filter((p) => -p[2] >= start && -p[2] < start + 48)
    if (!group.length) continue
    const section = new T.Group()
    chunk.near.add(section)
    const batch = new Batch(section, mat, group.length, geo)
    chunk.mirrors.push(batch.mesh)
    const center = chunk.idNum * L + start + 24
    chunk.extras.push((s) => {
      section.visible = Math.abs(center - s) < distance + 24
    })
    for (const [x, y, z, h, a, b] of group) {
      const w = geo === fern ? h * 3.64 : h * crownWidth(a)
      const height = geo === fern ? h * 4 : h
      batch.put(x, y, z, w, height, w, b * 6.28, color.setRGB(a, b, crownLift(a, h)))
    }
  }
}
const crownWidth = (seed: number) => 0.244 + ((seed * 4) % 1) * 0.12
const crownLift = (seed: number, height: number) => (height < 10 ? 0 : ((seed * 11) % 1) ** 2 * 0.21)

export function plantForest(chunk: Chunk, data: Data, _route: Route) {
  const { trees, closeTrees } = data
  const color = new T.Color()
  const crowns = new Batch(chunk, canopy, trees.length, crown)
  crowns.mesh.castShadow = true
  crowns.mesh.customDepthMaterial = depth
  const trunks = new Batch(chunk.near, bark, closeTrees, stem)
  trunks.mesh.castShadow = true
  // The reflection pass already uses the full crown card including its stem.
  chunk.mirrors.push(trunks.mesh)
  for (let i = 0; i < trees.length; i++) {
    const [x, y, z, h, a, b] = trees[i]
    color.setRGB(a, b, i < closeTrees ? crownLift(a, h) : -1)
    crowns.put(x, y, z, h * crownWidth(a), h, 1, (a - 0.5) * 1.4, color)
    if (i < closeTrees) {
      const r = h * (0.009 + 0.007 * b)
      trunks.put(x, y, z, r, h * 0.69, r, a * 6.28, color)
    }
  }
  detail(chunk, trees.slice(0, closeTrees), branches, boughs, 64)
  const ferns: Instance[] = []
  const verge = new Batch(chunk.near, brush, data.brush.length, tufts)
  chunk.mirrors.push(verge.mesh)
  for (const item of data.brush) {
    const [x, y, z, h, kind, b] = item
    if (kind === 3) {
      ferns.push(item)
      continue
    }
    const w = h * (kind === 2 ? 1.21 : 1.85)
    verge.put(x, y, z, w, h, w, b * 6.28, color.setRGB(kind, b, 0))
  }
  detail(chunk, ferns, fronds, fern, 38)
}

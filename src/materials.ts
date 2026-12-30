import * as T from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { random } from './route'
import fir from './art/fir.webp'
import clouds from './art/clouds.hdr?url'
import forest from './art/misty_pines.hdr?url'
import atmosphere from './shaders/atmosphere.glsl?raw'
import soil from './shaders/soil.glsl?raw'
import pavement from './shaders/pavement.glsl?raw'
import vertexShader from './shaders/surface.vert?raw'

const images = import.meta.glob<string>('./art/*.webp', { eager: true, query: '?url', import: 'default' })
const loader = new T.TextureLoader()
const textures = new Map<string, T.Texture>()
export function tile(name: string) {
  let t = textures.get(name)
  if (!t) {
    t = loader.load(images['./art/' + name + '.webp'])
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = name.includes('-') ? 4 : 8
    if (!name.includes('-')) t.colorSpace = T.SRGBColorSpace
    textures.set(name, t)
  }
  return t
}
export const pine = loader.load(fir)
pine.colorSpace = T.SRGBColorSpace
pine.anisotropy = 4
const rand = random(815)
const noise = new T.DataTexture(Uint8Array.from({ length: 512 ** 2 * 4 }, () => rand() * 256), 512, 512)
noise.wrapS = noise.wrapT = T.RepeatWrapping
noise.magFilter = T.LinearFilter
noise.minFilter = T.LinearMipMapLinearFilter
noise.generateMipmaps = noise.needsUpdate = true

export const uni = {
  sitePose: { value: new T.Vector4() },
  siteKind: { value: 0 },
  secondIsland: { value: new T.Vector2() },
  mist: { value: new T.Vector3(0.58, 0.68, 0.72) },
  sky: { value: new T.Vector3(0.26, 0.39, 0.49) },
  daylight: { value: 0.75 },
  haze: { value: 0.008 },
  wet: { value: 0.85 },
  rain: { value: 0 },
  clock: { value: 0 },
  cloud: { value: 0.87 },
  lightOn: { value: 1 },
  vehicle: { value: new T.Vector3() },
  head: { value: new T.Vector3() },
  ahead: { value: new T.Vector3() },
  sunlight: { value: new T.Vector3() },
  reflection: { value: null as T.Texture | null },
  matrixRef: { value: new T.Matrix4() },
  reflectQ: { value: 1 },
  noiseMap: { value: noise },
  pond: { value: 0 },
  wash: { value: 1e4 },
  farLimit: { value: 520 },
  horizon: { value: 1550 },
  mirrorPass: { value: 0 }, // -1 rear view, 0 main, 1 road reflection
  phaseZ: { value: 0 },
  detail: { value: 1 },
}
export const common = atmosphere
const skyTex = new HDRLoader().load(clouds, (t) => (t.wrapS = T.RepeatWrapping))
export function illuminate(scene: T.Scene) {
  // Three caches the PMREM once for the lifetime of the scene.
  new HDRLoader().load(forest, (t) => {
    t.mapping = T.EquirectangularReflectionMapping
    scene.environment = t
  })
}

function surface(kind: number, names: string[]) {
  const maps: Record<string, T.IUniform> = {}
  for (const name of names) {
    maps[name + 'Base'] = { value: tile(name) }
    maps[name + 'N'] = { value: tile(name + '-n') }
    maps[name + 'P'] = { value: tile(name + '-p') }
  }
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    defines: { KIND: kind },
    lights: true,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.lights), ...uni, ...maps },
    vertexShader,
    fragmentShader: `
      #include <common>
      #include <packing>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      varying vec2 uv0;
      varying vec3 wp, face;
      varying float ao;
      uniform float mirrorPass;
      ${common}
      ${kind === 0 || kind === 4 ? soil : pavement}
    `,
  })
}
export const ground = surface(0, ['duff', 'floor', 'meadow', 'moss']),
  street = surface(1, ['asphalt', 'gravel']),
  side = surface(2, ['asphalt', 'gravel']),
  water = surface(3, []),
  rock = surface(4, ['moss'])

export const dome = new T.Mesh(
  new T.SphereGeometry(6300, 40, 22),
  new T.ShaderMaterial({
    uniforms: { ...uni, clouds: { value: skyTex } },
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    side: T.BackSide,
    depthWrite: false,
    fragmentShader: common + `
      varying vec3 ray;
      uniform sampler2D clouds;
      void main(){
        vec3 dir=normalize(ray);
        float h=max(.0,dir.y);
        vec2 st=vec2(atan(dir.z,dir.x)*.15915494+.84+clock*.00016,asin(h)*.31831+.5);
        vec3 hdr=texture2D(clouds,st).rgb;
        float diffuse=dot(hdr,vec3(.23,.66,.11));
        float glare=pow(max(0.,dot(dir,sunlight)),14.);
        vec3 air=mix(mist,sky,sqrt(min(1.,h*1.35)));
        vec3 banks=mix(air,mist,.5)*(.57+.81*diffuse/(.9+diffuse));
        banks+=vec3(.17,.16,.135)*daylight*smoothstep(.88,2.4,diffuse);
        vec3 col=mix(air,banks,cloud);
        col+=daylight*vec3(.39,.32,.21)*glare*(1.-.84*cloud);
        gl_FragColor=vec4(mix(mist,col,smoothstep(.005,.15,h)),1.);
      }`,
  })
)
// The sky fills only uncovered pixels.
dome.renderOrder = 20

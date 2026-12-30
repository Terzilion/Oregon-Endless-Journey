import * as T from 'three'
import { model } from './models'

const paints = [0x34594d, 0x9a5c28, 0x923b33, 0x603a30].map((color) =>
  new T.MeshPhysicalMaterial({
    vertexColors: true, color, metalness: 0.39, roughness: 0.28, clearcoat: 0.8,
  })
)
const glazing = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.46, roughness: 0.18 })
const wheels = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.61, metalness: 0.09 })

const shadow = new T.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  vertexShader: `
    varying vec2 st;
    void main() {
      st=uv*2.-1.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader: `
    varying vec2 st;
    void main() {
      float edge=length(max(abs(st)-vec2(.51,.61),0.)*vec2(2.2,3.2));
      gl_FragColor=vec4(.008,.009,.012,.78*(1.-smoothstep(.0,1.,edge)));
    }`,
})
const footprint = new T.PlaneGeometry(3.35, 6.24).rotateX(-Math.PI / 2)
const plate = new T.PlaneGeometry(0.407, 0.175)
footprint.userData.shared = plate.userData.shared = true
function registration(id: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 112
  const g = canvas.getContext('2d')!
  g.fillStyle = '#dfebdb'
  g.fillRect(0, 0, 256, 112)
  g.fillStyle = '#367052'
  g.textAlign = 'center'
  g.font = 'bold 23px Georgia'
  g.fillText('OREGON', 128, 24)
  g.fill(new Path2D('M128 25L108 61H117L99 89H124V102H132V89H157L139 61H148Z'))
  g.fillStyle = '#142c40'
  g.font = 'bold 52px monospace'
  g.fillText(id.slice(0, 3), 55, 85, 91)
  g.fillText(id.slice(3), 201, 85, 91)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({ map, roughness: 0.42 })
}
const plates = ['184PNE', '975NTH', '528FRS', '970TRK'].map(registration)

// Parked cars and the exterior of the player's car share the Blender buffers.
export function wagon(paint = 3) {
  const car = new T.Group()
  for (const [name, material] of Object.entries({ wagonPaint: paints[paint], autoGlass: glazing, wheels })) {
    const mesh = new T.Mesh(model(name), material)
    mesh.castShadow = mesh.receiveShadow = true
    car.add(mesh)
  }
  const contact = new T.Mesh(footprint, shadow)
  contact.position.y = 0.018
  car.add(contact)
  const tag = new T.Mesh(plate, plates[paint])
  tag.position.set(0, 0.653, 2.4)
  car.add(tag)
  return car
}

// The inspection camera can see the lamp lenses as well as the road beam.
export function runningLights() {
  const lamps = new T.Group()
  const back = new T.MeshBasicMaterial({ color: 0xff3516 })
  const front = new T.MeshBasicMaterial({ color: 0xffefcf })
  const lens = new T.PlaneGeometry(1, 1)
  for (const sign of [-1, 1]) {
    const tail = new T.Mesh(lens, back)
    tail.position.set(sign * 0.636, 0.748, 2.405)
    tail.scale.set(0.303, 0.102, 1)
    lamps.add(tail)
    for (const dx of [-0.094, 0.094]) {
      const beam = new T.Mesh(lens, front)
      beam.position.set(sign * 0.627 + dx, 0.696, -2.455)
      beam.scale.set(0.14, 0.105, 1)
      beam.rotation.y = Math.PI
      lamps.add(beam)
    }
  }
  return lamps
}

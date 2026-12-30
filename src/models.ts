import * as T from 'three'
import oregon from './art/oregon.bin?url&inline'
import forecourt from './art/forecourt.bin?url&inline'

// Blender's Y-up export. Keep the compact normal/UV format on disk and expand
// once at startup. Instances in adjacent chunks all share the same buffers.
const models = new Map<string, T.BufferGeometry>()
function readModels(asset: string) {
  const bytes = Uint8Array.from(atob(asset.slice(asset.indexOf(',') + 1)), (c) => c.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  const decoder = new TextDecoder()
  for (let at = 0; at < bytes.length;) {
    const name = decoder.decode(bytes.subarray(at, at + 16)).split('\0')[0]
    const count = view.getUint32(at + 16, true),
      indices = view.getUint32(at + 20, true)
    at += 24
    const p = new Float32Array(count * 3),
      normal = new Float32Array(count * 3)
    const rgb = new Float32Array(count * 3),
      uv = new Float32Array(count * 2)
    const color = new T.Color()
    for (let i = 0; i < count; i++, at += 24) {
      for (let j = 0; j < 3; j++) {
        p[i * 3 + j] = view.getFloat32(at + 4 * j, true)
        normal[i * 3 + j] = view.getInt8(at + 16 + j) / 127
      }
      color
        .setRGB(bytes[at + 19] / 255, bytes[at + 20] / 255, bytes[at + 21] / 255, T.SRGBColorSpace)
        .toArray(rgb, i * 3)
      uv[2 * i] = view.getInt16(at + 12, true) / 1024
      uv[2 * i + 1] = view.getInt16(at + 14, true) / 1024
    }
    const geo = new T.BufferGeometry()
    geo.setIndex(new T.BufferAttribute(new Uint16Array(bytes.buffer, at, indices), 1))
    geo.setAttribute('position', new T.BufferAttribute(p, 3))
    geo.setAttribute('normal', new T.BufferAttribute(normal, 3))
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
    geo.name = name
    geo.userData.shared = true
    models.set(name, geo)
    at += indices * 2
  }
}
readModels(oregon)
readModels(forecourt)
export function model(name: string) {
  const g = models.get(name)
  if (!g) throw new Error('Missing Blender mesh ' + name)
  return g
}

import * as T from 'three'
import meshURL from './art/talus.bin?url&inline'

// Three decimated scans, encoded as counts, signed normalized XYZ and triangle indices.
export function talus() {
  const binary = atob(meshURL.split(',')[1])
  const data = Uint8Array.from(binary, c => c.charCodeAt(0)).buffer
  let offset = 0
  const meshes: T.BufferGeometry[] = []
  while (offset < data.byteLength) {
    const [n, f] = new Uint16Array(data, offset, 2)
    offset += 4
    const g = new T.BufferGeometry()
    const pos = new Int16Array(data, offset, n * 3)
    g.setAttribute('position', new T.BufferAttribute(Float32Array.from(pos, x => x / 32765), 3))
    offset += n * 6
    g.setIndex(new T.BufferAttribute(new Uint16Array(data, offset, f * 3), 1))
    offset += f * 6
    g.computeVertexNormals()
    meshes.push(g)
  }
  return meshes
}

import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { tile } from './materials'
import roadside from '../models/Roadside.glb?url&inline'

const library = new Map<string, T.Group>()

// Keep the named, editable assemblies in the source GLB. Batch linked
// dispensers, guards and islands once for the runtime, also across reloads.
export async function loadArchitecture() {
  const { scene } = await new GLTFLoader().loadAsync(roadside)
  for (const root of scene.children) {
    const group = new T.Group()
    group.name = root.name
    root.position.set(0, 0, 0)
    root.updateMatrixWorld(true)
    const uses = new Map<T.BufferGeometry, T.Mesh[]>()
    root.traverse((mesh) => {
      if (!(mesh instanceof T.Mesh)) return
      // The standalone slab is replaced by the route's graded, wet pavement.
      if (mesh.name.startsWith('Apron')) return
      const geo = mesh.geometry
      geo.userData.shared = true
      if (!uses.has(geo)) uses.set(geo, [])
      uses.get(geo)!.push(mesh)
    })
    for (const [geo, list] of uses) {
      const mat = list[0].material as T.MeshStandardMaterial
      if (mat.name === 'Arborvitae') mat.color.setHex(0x9ab088)
      if (mat.name === 'Frosted glass') mat.emissiveIntensity = 0.28
      if (mat.name === 'Lot asphalt') {
        mat.map = tile('asphalt')
        mat.normalMap = tile('asphalt-n')
        mat.roughnessMap = tile('asphalt-p')
      }
      if (mat.transparent) {
        mat.depthWrite = false
        mat.envMapIntensity = 2.4
        mat.opacity = 0.39
        mat.forceSinglePass = true
      }
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.emissiveMap])
        if (tex) tex.anisotropy = 4
      let part: T.Mesh
      if (list.length === 1) {
        part = new T.Mesh(geo, mat)
        part.applyMatrix4(list[0].matrixWorld)
      } else {
        const batch = new T.InstancedMesh(geo, mat, list.length)
        list.forEach((v, i) => batch.setMatrixAt(i, v.matrixWorld))
        part = batch
      }
      part.name = list[0].name
      part.castShadow = !mat.transparent && !mat.emissiveMap
      part.receiveShadow = !mat.transparent
      group.add(part)
    }
    library.set(root.name, group)
  }
}

export function architecture(name: string) {
  return library.get(name)!.clone()
}

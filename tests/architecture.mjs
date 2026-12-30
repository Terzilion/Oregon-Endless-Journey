import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { forecourts } from '../src/forecourts.ts'

const raw = readFileSync(new URL('../models/Roadside.glb', import.meta.url))
const glb = JSON.parse(raw.toString('utf8', 20, 20 + raw.readUInt32LE(12)))

test('The portable GLB has embedded surface maps, UVs and independent assemblies', () => {
  assert.equal(raw.readUInt32LE(8), raw.length)
  assert.ok(glb.images.every((image) => image.bufferView !== undefined && !image.uri))
  for (const mesh of glb.meshes) for (const primitive of mesh.primitives) {
    for (const key of ['POSITION', 'NORMAL', 'TEXCOORD_0'])
      assert.ok(glb.accessors[primitive.attributes[key]]?.count > 0, mesh.name + ' ' + key)
    const v = glb.accessors[primitive.attributes.POSITION]
    const idx = glb.accessors[primitive.indices]
    const start = 28 + raw.readUInt32LE(12) + (glb.bufferViews[idx.bufferView].byteOffset || 0) + (idx.byteOffset || 0)
    const stride = idx.componentType === 5123 ? 2 : 4
    for (let j = 0; j < idx.count; j++)
      assert.ok(raw.readUIntLE(start + stride * j, stride) < v.count, mesh.name)
  }
  for (const name of ['Cast concrete', 'Cedar lap', 'Sandstone', 'Douglas fir', 'Red shakes', 'Ledgestone', 'Standing seam']) {
    const mat = glb.materials.find((m) => m.name === name)
    assert.ok(mat.normalTexture && mat.pbrMetallicRoughness.baseColorTexture && mat.pbrMetallicRoughness.metallicRoughnessTexture)
  }
  assert.ok(glb.materials.some((m) => m.emissiveTexture))
  assert.ok(glb.materials.some((m) => m.alphaMode === 'BLEND'))
  for (const name of ['Lodge', 'Studio', 'Pines', 'Suites', 'Cottage'])
    assert.ok(glb.nodes.find((n) => n.name === name).children.length >= 2)
})

test('All pump and pier transforms match the service coordinates', () => {
  for (const { name, pumps } of forecourts) {
    const parts = glb.nodes.find((n) => n.name === name).children.map((i) => glb.nodes[i])
    const dispensers = parts.filter((n) => n.name.includes('dispenser'))
    assert.equal(dispensers.length, pumps.length)
    for (const [x, z] of pumps)
      assert.ok(dispensers.some((n) => Math.abs(n.translation[0] - x) < .001 && Math.abs(n.translation[2] - z) < .001))
    const supports = parts.filter((n) => n.name.startsWith('Pier assemblies'))
    assert.equal(supports.length, 2)
    assert.ok(supports.every((n) => !n.translation))
  }
})

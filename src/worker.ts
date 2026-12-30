import { generate, distant } from './generate.ts'
self.onmessage = ({ data: { seed, id, density, epoch, far } }) => {
  if (far) {
    const data = distant(seed, id)
    self.postMessage(
      { epoch, data, far },
      { transfer: [data.ground.buffer, ...(data.bed ? [data.bed.buffer] : [])] }
    )
    return
  }
  const data = generate(seed, id, density)
  self.postMessage(
    { epoch, data },
    {
      transfer: [
        data.ground.buffer,
        ...(data.bed ? [data.bed.buffer] : []),
        data.cover.buffer,
        data.water.buffer,
      ],
    }
  )
}

import type { LabScene } from '../lab-scene'

/** Clears the canvas to amber: proves that the lab, the device and the screenshot path work. */
const scene: LabScene = {
  render({ gpu }) {
    const encoder = gpu.device.createCommandEncoder()
    encoder
      .beginRenderPass({
        colorAttachments: [
          { view: gpu.context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [1, 0.6, 0.1, 1] },
        ],
      })
      .end()
    gpu.device.queue.submit([encoder.finish()])
    return Promise.resolve()
  },
}

export default scene

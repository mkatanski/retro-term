import type { BurnInPass, PassContext } from '../../contracts/render'
import { PHOSPHORS } from '../phosphor'
import { luminance } from '../text/color-space'
import { ExposureMeter, FADE_SECONDS, RISE_SECONDS, type Exposure } from './burn-in'
import burnInWgsl from './burn-in.wgsl?raw'
import fullscreenWgsl from './fullscreen.wgsl?raw'
import type { PassProfiler } from './pass-profiler'

/** Fixed, so that a ghost stays on the glass when the window changes its size. About half of the default screen. */
const SIZE = { width: 1024, height: 576 } as const
const EXACT_FORMAT: GPUTextureFormat = 'r32float'
const SHOWN_FORMAT: GPUTextureFormat = 'r16float'
/** Numbers of one step, and where those of a second step in the same frame begin. */
const STEP_BYTES = 16
const STEP_STRIDE = 256

export interface BurnInOptions {
  /** Time burns the picture in only when age() says so. */
  readonly still: boolean
  readonly profiler?: PassProfiler
}

export interface CrtBurnInPass extends BurnInPass {
  /** Lets this many seconds pass in front of the picture that is shown now; takes effect with the next frame. */
  age(seconds: number): void
  /** Burns in what the last picture has not left behind yet. Call before resize() when that takes its texture away. */
  settle(encoder: GPUCommandEncoder, time: number): void
}

/** A picture that was shown, and what turns its light into a share of default text light. */
interface ShownPicture {
  readonly light: GPUTextureView
  readonly exposure: number
}

/**
 * Collects what still pictures burn into the phosphor, in one small pass about once a second (TUBE-02).
 *
 * It reads the picture of the frame before, because that is the one that stood on the tube until now: `light` must stay
 * intact until the end of the frame after it, as the two textures of the phosphor pass do.
 */
export function createBurnInPass(device: GPUDevice, { still, profiler }: BurnInOptions): CrtBurnInPass {
  const layout = device.createBindGroupLayout({
    label: 'burn-in',
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
    ],
  })
  const module = device.createShaderModule({ label: 'burn-in', code: [fullscreenWgsl, burnInWgsl].join('\n') })
  const pipeline = device.createRenderPipeline({
    label: 'burn-in',
    layout: device.createPipelineLayout({ label: 'burn-in', bindGroupLayouts: [layout] }),
    vertex: { module, entryPoint: 'fullscreen_vertex' },
    fragment: { module, entryPoint: 'burn_in_fragment', targets: [{ format: EXACT_FORMAT }, { format: SHOWN_FORMAT }] },
    primitive: { topology: 'triangle-list' },
  })
  const sampler = device.createSampler({ label: 'burn-in', magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' })

  const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
  const exact = [0, 1].map((index) => device.createTexture({ label: `burn-in ${index}`, size: SIZE, format: EXACT_FORMAT, usage }))
  const views = exact.map((texture) => texture.createView())
  const shown = device.createTexture({ label: 'burn-in shown', size: SIZE, format: SHOWN_FORMAT, usage })
  const shownView = shown.createView()
  const darkness = device.createTexture({ label: 'burn-in dark tube', size: [1, 1], format: SHOWN_FORMAT, usage })
  const uniforms = device.createBuffer({ label: 'burn-in', size: 2 * STEP_STRIDE, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const dark: ShownPicture = { light: darkness.createView(), exposure: 0 }

  const meter = new ExposureMeter<ShownPicture>(!still)
  let current = 0
  let coil = 0

  const encodeStep = (encoder: GPUCommandEncoder, { picture, seconds }: Exposure<ShownPicture>, index: number): void => {
    const previous = views[current]
    current = 1 - current
    const target = views[current]
    if (previous === undefined || target === undefined) return
    const { light, exposure } = picture ?? dark
    const offset = index * STEP_STRIDE
    device.queue.writeBuffer(uniforms, offset, new Float32Array([Math.exp(-seconds / RISE_SECONDS), Math.exp(-seconds / FADE_SECONDS), exposure, 0]))
    const timestampWrites = profiler?.timestampWrites('burn-in')
    const pass = encoder.beginRenderPass({
      label: 'burn-in',
      colorAttachments: [target, shownView].map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      ...(timestampWrites === undefined ? {} : { timestampWrites }),
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, device.createBindGroup({
      label: 'burn-in',
      layout,
      entries: [
        { binding: 0, resource: { buffer: uniforms, offset, size: STEP_BYTES } },
        { binding: 1, resource: sampler },
        { binding: 2, resource: light },
        { binding: 3, resource: previous },
      ],
    }))
    pass.draw(3)
    pass.end()
  }

  const encodeErasure = (encoder: GPUCommandEncoder): void => {
    encoder.beginRenderPass({
      label: 'burn-in erased',
      colorAttachments: [...views, shownView].map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
    }).end()
  }

  return {
    resize() {
      meter.forgetPicture()
    },

    encode({ encoder, input }: PassContext, light: GPUTextureView): GPUTextureView {
      const { settings, signal, time } = input
      const picture: ShownPicture = { light, exposure: 1 / luminance(PHOSPHORS[settings.phosphor].text) }
      const burning = settings.burnIn > 0 && settings.effects !== 'off'
      // Steps come first: what was burnt in before the coil was switched on is gone with it.
      meter.frame(time, picture, burning).forEach((step, index) => { encodeStep(encoder, step, index) })
      if (signal.degauss > coil) {
        encodeErasure(encoder)
        meter.reset()
      }
      coil = signal.degauss
      return shownView
    },

    age(seconds) {
      meter.age(seconds)
    },

    settle(encoder, time) {
      meter.settle(time).forEach((step, index) => { encodeStep(encoder, step, index) })
    },

    dispose() {
      for (const texture of [...exact, shown, darkness]) texture.destroy()
      uniforms.destroy()
    },
  }
}

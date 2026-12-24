import fullscreenWgsl from './fullscreen.wgsl?raw'

export interface FullscreenPipelineOptions {
  readonly label: string
  /** WGSL placed before the fragment source: shared structs and functions. */
  readonly prelude?: readonly string[]
  readonly fragment: string
  readonly entryPoint: string
  readonly format: GPUTextureFormat
  readonly layout: GPUBindGroupLayout
  readonly blend?: GPUBlendState
}

/** A pipeline that runs one fragment shader over the whole target. Draw it with `draw(3)`. */
export function createFullscreenPipeline(device: GPUDevice, options: FullscreenPipelineOptions): GPURenderPipeline {
  const module = device.createShaderModule({
    label: options.label,
    code: [...(options.prelude ?? []), fullscreenWgsl, options.fragment].join('\n'),
  })
  return device.createRenderPipeline({
    label: options.label,
    layout: device.createPipelineLayout({ label: options.label, bindGroupLayouts: [options.layout] }),
    vertex: { module, entryPoint: 'fullscreen_vertex' },
    fragment: {
      module,
      entryPoint: options.entryPoint,
      targets: [options.blend === undefined ? { format: options.format } : { format: options.format, blend: options.blend }],
    },
    primitive: { topology: 'triangle-list' },
  })
}

export interface FullscreenDraw {
  readonly label: string
  readonly target: GPUTextureView
  readonly pipeline: GPURenderPipeline
  readonly bindGroup: GPUBindGroup
  /** Keeps what the target already holds, for passes that blend into it. */
  readonly keepTarget?: boolean
  readonly blendConstant?: number
  readonly timestampWrites?: GPURenderPassTimestampWrites | undefined
}

export function drawFullscreen(encoder: GPUCommandEncoder, draw: FullscreenDraw): void {
  const pass = encoder.beginRenderPass({
    label: draw.label,
    colorAttachments: [{ view: draw.target, loadOp: draw.keepTarget === true ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    ...(draw.timestampWrites === undefined ? {} : { timestampWrites: draw.timestampWrites }),
  })
  pass.setPipeline(draw.pipeline)
  pass.setBindGroup(0, draw.bindGroup)
  if (draw.blendConstant !== undefined) pass.setBlendConstant([draw.blendConstant, draw.blendConstant, draw.blendConstant, draw.blendConstant])
  pass.draw(3)
  pass.end()
}

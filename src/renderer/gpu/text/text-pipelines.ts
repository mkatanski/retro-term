import { LIGHT_FORMAT } from '../gpu-device'
import textWgsl from './text.wgsl?raw'

export interface TextPipelines {
  readonly layout: GPUBindGroupLayout
  /** Backgrounds, lines and cursor, over the whole target. */
  readonly field: GPURenderPipeline
  /** One quad per cell. */
  readonly glyphs: GPURenderPipeline
}

export async function createTextPipelines(device: GPUDevice): Promise<TextPipelines> {
  const module = device.createShaderModule({ label: 'text', code: textWgsl })
  const everywhere = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT
  const layout = device.createBindGroupLayout({
    label: 'text',
    entries: [
      { binding: 0, visibility: everywhere, buffer: { type: 'uniform' } },
      { binding: 1, visibility: everywhere, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } },
    ],
  })
  const create = (label: string, topology: GPUPrimitiveTopology, target: GPUColorTargetState): Promise<GPURenderPipeline> =>
    device.createRenderPipelineAsync({
      label: `text ${label}`,
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module, entryPoint: `${label}_vertex` },
      fragment: { module, entryPoint: `${label}_fragment`, targets: [target] },
      primitive: { topology },
    })
  const over: GPUBlendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  }
  const [field, glyphs] = await Promise.all([
    create('field', 'triangle-list', { format: LIGHT_FORMAT }),
    create('glyph', 'triangle-strip', { format: LIGHT_FORMAT, blend: over }),
  ])
  return { layout, field, glyphs }
}

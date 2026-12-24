import type { CompositeInputs, CompositePass, PassContext } from '../../contracts/render'
import crtGeometryWgsl from '../crt-geometry.wgsl?raw'
import frameWgsl from '../frame.wgsl?raw'
import { COMPOSITE_FLOATS, packCompositeParams } from './composite-params'
import compositeWgsl from './composite.wgsl?raw'
import { createFullscreenPipeline, drawFullscreen } from './fullscreen-pipeline'
import type { PassProfiler } from './pass-profiler'

/** The composite pass plus the one fact about the display that no frame carries. */
export interface CrtCompositePass extends CompositePass {
  /** Brightest value the display shows in units of SDR white (1 = SDR). Highlights roll off towards it. */
  setHeadroom(headroom: number): void
}

/**
 * Draws the final picture into `target`: signal faults, curvature, raster, scanlines, snow, glass and
 * the chassis around it, tone-mapped and sRGB-encoded with premultiplied alpha.
 */
export function createCompositePass(device: GPUDevice, targetFormat: GPUTextureFormat, profiler?: PassProfiler): CrtCompositePass {
  const layout = device.createBindGroupLayout({
    label: 'composite',
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ],
  })
  const pipeline = createFullscreenPipeline(device, {
    label: 'composite',
    prelude: [frameWgsl, crtGeometryWgsl],
    fragment: compositeWgsl,
    entryPoint: 'composite_fragment',
    format: targetFormat,
    layout,
  })
  const sampler = device.createSampler({ label: 'composite', magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' })
  const uniforms = device.createBuffer({ label: 'crt', size: COMPOSITE_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const data = new Float32Array(COMPOSITE_FLOATS)

  let dpr = 1
  let headroom = 1
  let bound: { frame: GPUBuffer; inputs: CompositeInputs; group: GPUBindGroup } | null = null

  const bindGroupFor = (frame: GPUBuffer, inputs: CompositeInputs): GPUBindGroup => {
    const same = bound?.frame === frame && bound.inputs.phosphor === inputs.phosphor && bound.inputs.bloom === inputs.bloom && bound.inputs.chassis === inputs.chassis
    if (bound !== null && same) return bound.group
    const group = device.createBindGroup({
      label: 'composite',
      layout,
      entries: [
        { binding: 0, resource: { buffer: frame } },
        { binding: 1, resource: { buffer: uniforms } },
        { binding: 2, resource: sampler },
        { binding: 3, resource: inputs.phosphor },
        { binding: 4, resource: inputs.bloom },
        { binding: 5, resource: inputs.chassis },
      ],
    })
    bound = { frame, inputs: { ...inputs }, group }
    return group
  }

  return {
    resize(_layout, pixelRatio) {
      dpr = pixelRatio
    },
    setHeadroom(value) {
      headroom = value
    },
    encode(context: PassContext, inputs: CompositeInputs, target: GPUTextureView): void {
      const { settings, signal, reducedMotion } = context.input
      packCompositeParams(data, settings, signal, { dpr, headroom, reducedMotion })
      device.queue.writeBuffer(uniforms, 0, data)
      drawFullscreen(context.encoder, {
        label: 'composite',
        target,
        pipeline,
        bindGroup: bindGroupFor(context.frame, inputs),
        timestampWrites: profiler?.timestampWrites('composite'),
      })
    },
    dispose() {
      uniforms.destroy()
      bound = null
    },
  }
}

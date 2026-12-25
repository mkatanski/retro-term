import type { CompositeInputs, CompositePass } from '../../contracts/render'
import crtGeometryWgsl from '../crt-geometry.wgsl?raw'
import frameWgsl from '../frame.wgsl?raw'
import { COMPOSITE_FLOATS, packCompositeParams } from './composite-params'
import compositeWgsl from './composite.wgsl?raw'
import degaussWgsl from './degauss.wgsl?raw'
import { createFullscreenPipeline, drawFullscreen } from './fullscreen-pipeline'
import { createGlassDirt } from './glass-dirt'
import glassWgsl from './glass.wgsl?raw'
import type { PassProfiler } from './pass-profiler'

/** The composite pass of the contract, which also takes one fact about the display that no frame carries. */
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
      { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ],
  })
  const pipeline = createFullscreenPipeline(device, {
    label: 'composite',
    prelude: [frameWgsl, crtGeometryWgsl, degaussWgsl, glassWgsl],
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
  const glass = createGlassDirt(device)
  let bound: { readonly resources: readonly (GPUBuffer | GPUTextureView)[]; readonly group: GPUBindGroup } | null = null

  const bindGroupFor = (frame: GPUBuffer, { phosphor, bloom, chassis, burnIn }: CompositeInputs, dirt: GPUTextureView): GPUBindGroup => {
    const resources = [frame, phosphor, bloom, chassis, burnIn, dirt]
    if (bound?.resources.every((resource, index) => resource === resources[index]) === true) return bound.group
    const group = device.createBindGroup({
      label: 'composite',
      layout,
      entries: [
        { binding: 0, resource: { buffer: frame } },
        { binding: 1, resource: { buffer: uniforms } },
        { binding: 2, resource: sampler },
        { binding: 3, resource: phosphor },
        { binding: 4, resource: bloom },
        { binding: 5, resource: chassis },
        { binding: 6, resource: burnIn },
        { binding: 7, resource: dirt },
      ],
    })
    bound = { resources, group }
    return group
  }

  return {
    resize(chassis, pixelRatio) {
      dpr = pixelRatio
      glass.resize(chassis, pixelRatio)
    },
    setHeadroom(value) {
      headroom = value
    },
    encode(context, inputs, target) {
      const { settings, signal, reducedMotion, place } = context.input
      packCompositeParams(data, settings, signal, { dpr, headroom, reducedMotion, place })
      const dirt = glass.encode(context.encoder, settings.glass > 0 && settings.effects !== 'off')
      device.queue.writeBuffer(uniforms, 0, data)
      drawFullscreen(context.encoder, {
        label: 'composite',
        target,
        pipeline,
        bindGroup: bindGroupFor(context.frame, inputs, dirt),
        timestampWrites: profiler?.timestampWrites('composite'),
      })
    },
    dispose() {
      glass.dispose()
      uniforms.destroy()
      bound = null
    },
  }
}

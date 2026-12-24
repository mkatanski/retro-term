import type { BloomPass, PassContext } from '../../contracts/render'
import { LIGHT_FORMAT } from '../gpu-device'
import bloomWgsl from './bloom.wgsl?raw'
import { lightTextureSize } from '../light-texture'
import { bloomMipSizes, bloomWeights, lerpFactors } from './crt-math'
import { createFullscreenPipeline, drawFullscreen } from './fullscreen-pipeline'
import type { PassProfiler } from './pass-profiler'

interface Level {
  readonly texture: GPUTexture
  readonly view: GPUTextureView
  /** Samples this level; used by the level above when the chain is folded back. */
  readonly asSource: GPUBindGroup
}

/**
 * The halo of the picture: a tight one that hugs the strokes plus a wide veil, normalised so that a
 * flat field keeps its level. Returns a texture of half the screen's size. The GLOW knob is applied
 * by the composite pass, so the chassis can use the same texture for the light the screen casts.
 */
export function createBloomPass(device: GPUDevice, profiler?: PassProfiler): BloomPass {
  const layout = device.createBindGroupLayout({
    label: 'bloom',
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ],
  })
  const down = createFullscreenPipeline(device, { label: 'bloom down', fragment: bloomWgsl, entryPoint: 'bloom_down', format: LIGHT_FORMAT, layout })
  const up = createFullscreenPipeline(device, {
    label: 'bloom up',
    fragment: bloomWgsl,
    entryPoint: 'bloom_up',
    format: LIGHT_FORMAT,
    layout,
    blend: {
      color: { operation: 'add', srcFactor: 'constant', dstFactor: 'one-minus-constant' },
      alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'zero' },
    },
  })
  const sampler = device.createSampler({ label: 'bloom', magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' })

  let levels: Level[] = []
  let factors: number[] = []
  let sourceGroups = new WeakMap<GPUTextureView, GPUBindGroup>()

  const sampling = (view: GPUTextureView): GPUBindGroup =>
    device.createBindGroup({ label: 'bloom', layout, entries: [{ binding: 0, resource: sampler }, { binding: 1, resource: view }] })

  const destroyLevels = (): void => {
    levels.forEach((level) => { level.texture.destroy() })
    levels = []
    sourceGroups = new WeakMap()
  }

  return {
    resize(chassis, dpr) {
      const sizes = bloomMipSizes(lightTextureSize(chassis.screen, dpr))
      factors = lerpFactors(bloomWeights(sizes.length, dpr))
      const unchanged = sizes.length === levels.length && sizes.every((size, index) => {
        const texture = levels[index]?.texture
        return texture?.width === size.width && texture.height === size.height
      })
      if (unchanged) return
      destroyLevels()
      levels = sizes.map((size, index) => {
        const texture = device.createTexture({
          label: `bloom ${index}`,
          size,
          format: LIGHT_FORMAT,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        })
        const view = texture.createView()
        return { texture, view, asSource: sampling(view) }
      })
    },

    encode(context: PassContext, light: GPUTextureView): GPUTextureView {
      const [first] = levels
      if (first === undefined) throw new Error('BloomPass.encode called before resize')
      let source = sourceGroups.get(light)
      if (source === undefined) {
        source = sampling(light)
        sourceGroups.set(light, source)
      }
      for (const [index, level] of levels.entries()) {
        const label = `bloom down ${index}`
        drawFullscreen(context.encoder, { label, target: level.view, pipeline: down, bindGroup: source, timestampWrites: profiler?.timestampWrites(label) })
        source = level.asSource
      }
      for (let index = levels.length - 2; index >= 0; index -= 1) {
        const target = levels[index]
        const below = levels[index + 1]
        if (target === undefined || below === undefined) continue
        const label = `bloom up ${index}`
        drawFullscreen(context.encoder, {
          label,
          target: target.view,
          pipeline: up,
          bindGroup: below.asSource,
          keepTarget: true,
          blendConstant: factors[index] ?? 0,
          timestampWrites: profiler?.timestampWrites(label),
        })
      }
      return first.view
    },

    dispose() {
      destroyLevels()
    },
  }
}

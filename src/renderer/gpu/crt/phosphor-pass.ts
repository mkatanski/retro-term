import type { PhosphorId } from '@shared/settings'
import type { PassContext, PhosphorPass } from '../../contracts/render'
import { LIGHT_FORMAT } from '../gpu-device'
import { lightTextureSize } from '../light-texture'
import { PHOSPHORS } from '../phosphor'
import { AFTERGLOW_AMOUNT } from './afterglow'
import { AFTERGLOW_CUTOFF, TAIL_KNEE } from './crt-math'
import { createFullscreenPipeline, drawFullscreen } from './fullscreen-pipeline'
import type { PassProfiler } from './pass-profiler'
import phosphorWgsl from './phosphor.wgsl?raw'
import { TWO_LAYERS } from './two-layers'

/** Of the struct Afterglow in phosphor.wgsl. */
const UNIFORM_FLOATS = 20

interface Target {
  readonly texture: GPUTexture
  readonly view: GPUTextureView
}

/**
 * Phosphor persistence. Keeps the glow of the previous frame in a second texture and swaps the two
 * every frame: the picture is the brighter of the fresh text and the decayed afterglow, so a still
 * picture is exactly its text. The texture of the previous frame stays intact while the next one is
 * drawn; the burn-in pass relies on that.
 */
export function createPhosphorPass(device: GPUDevice, profiler?: PassProfiler): PhosphorPass {
  const layout = device.createBindGroupLayout({
    label: 'phosphor',
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ],
  })
  const pipeline = createFullscreenPipeline(device, {
    label: 'phosphor',
    fragment: phosphorWgsl,
    entryPoint: 'phosphor_fragment',
    format: LIGHT_FORMAT,
    layout,
  })
  const sampler = device.createSampler({ label: 'phosphor text', magFilter: 'linear', minFilter: 'linear' })
  const uniforms = device.createBuffer({ label: 'afterglow', size: UNIFORM_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const data = new Float32Array(UNIFORM_FLOATS)

  let targets: readonly [Target, Target] | null = null
  let current = 0
  let fresh = true
  let tube: PhosphorId | null = null
  let bindGroups = new WeakMap<GPUTextureView, [GPUBindGroup | null, GPUBindGroup | null]>()

  const createTarget = (width: number, height: number, index: number): Target => {
    const texture = device.createTexture({
      label: `phosphor ${index}`,
      size: { width, height },
      format: LIGHT_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    return { texture, view: texture.createView() }
  }

  const destroyTargets = (): void => {
    targets?.forEach((target) => { target.texture.destroy() })
    targets = null
    bindGroups = new WeakMap()
  }

  const bindGroupFor = (text: GPUTextureView, previous: Target, previousIndex: number): GPUBindGroup => {
    const cached = bindGroups.get(text) ?? [null, null]
    bindGroups.set(text, cached)
    cached[previousIndex] ??= device.createBindGroup({
      label: 'phosphor',
      layout,
      entries: [
        { binding: 0, resource: { buffer: uniforms } },
        { binding: 1, resource: sampler },
        { binding: 2, resource: text },
        { binding: 3, resource: previous.view },
      ],
    })
    return cached[previousIndex]
  }

  return {
    resize(chassis, dpr) {
      const size = lightTextureSize(chassis.screen, dpr)
      if (targets?.[0].texture.width === size.width && targets[0].texture.height === size.height) return
      destroyTargets()
      targets = [createTarget(size.width, size.height, 0), createTarget(size.width, size.height, 1)]
      fresh = true
    },

    encode(context: PassContext, text: GPUTextureView): GPUTextureView {
      if (targets === null) throw new Error('PhosphorPass.encode called before resize')
      const { settings } = context.input
      const phosphor = PHOSPHORS[settings.phosphor]
      const amount = AFTERGLOW_AMOUNT[settings.effects]
      // Afterglow of another tube would keep the old hue: start again from the text (COLOR-01).
      const keep = !fresh && tube === settings.phosphor && amount > 0
      const layers = TWO_LAYERS[settings.phosphor]
      data.fill(0)
      data.set([
        phosphor.decay[0] * amount, phosphor.decay[1] * amount, phosphor.decay[2] * amount, context.dt,
        layers?.knee ?? TAIL_KNEE, AFTERGLOW_CUTOFF, keep ? 1 : 0, layers === undefined ? 0 : 1,
      ])
      if (layers !== undefined) {
        const { struck, struckFrom, struckFull, drop, held } = layers
        data.set([...struck, struckFrom, drop[0] * amount, drop[1] * amount, drop[2] * amount, struckFull, ...held], 8)
      }
      device.queue.writeBuffer(uniforms, 0, data)
      fresh = false
      tube = settings.phosphor

      const previousIndex = current
      current = 1 - current
      const previous = targets[previousIndex as 0 | 1]
      const target = targets[current as 0 | 1]
      drawFullscreen(context.encoder, {
        label: 'phosphor',
        target: target.view,
        pipeline,
        bindGroup: bindGroupFor(text, previous, previousIndex),
        timestampWrites: profiler?.timestampWrites('phosphor'),
      })
      return target.view
    },

    dispose() {
      destroyTargets()
      uniforms.destroy()
    },
  }
}

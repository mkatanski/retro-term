import type { ChassisLayout } from '../../chassis/layout'
import noiseWgsl from '../../chassis/pass/noise.wgsl?raw'
import { lightTextureSize } from '../light-texture'
import { createFullscreenPipeline, drawFullscreen } from './fullscreen-pipeline'
import dirtWgsl from './glass-dirt.wgsl?raw'

const FORMAT: GPUTextureFormat = 'rg8unorm'

/** Dust, hairs, fingerprints and smears on the glass, drawn once for each size and only when they are to be seen. */
export interface GlassDirt {
  resize(layout: ChassisLayout, dpr: number): void
  /** The dirt, one texel per device px of the screen; a single clean texel while `needed` is false. */
  encode(encoder: GPUCommandEncoder, needed: boolean): GPUTextureView
  dispose(): void
}

export function createGlassDirt(device: GPUDevice): GlassDirt {
  const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
  const clean = device.createTexture({ label: 'clean glass', size: [1, 1], format: FORMAT, usage })
  const cleanView = clean.createView()
  const uniforms = device.createBuffer({ label: 'glass', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  let pipeline: GPURenderPipeline | null = null
  let size = { width: 1, height: 1, unit: 1 }
  let baked: { readonly texture: GPUTexture; readonly view: GPUTextureView } | null = null

  const layout = device.createBindGroupLayout({
    label: 'glass dirt',
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }],
  })
  const bindGroup = device.createBindGroup({ label: 'glass dirt', layout, entries: [{ binding: 0, resource: { buffer: uniforms } }] })

  const release = (): void => {
    baked?.texture.destroy()
    baked = null
  }

  return {
    resize(chassis, dpr) {
      const next = { ...lightTextureSize(chassis.screen, dpr), unit: chassis.scale * dpr }
      if (next.width === size.width && next.height === size.height && next.unit === size.unit) return
      size = next
      release()
    },
    encode(encoder, needed) {
      if (!needed) return cleanView
      if (baked !== null) return baked.view
      pipeline ??= createFullscreenPipeline(device, {
        label: 'glass dirt', prelude: [noiseWgsl], fragment: dirtWgsl, entryPoint: 'glass_dirt_fragment', format: FORMAT, layout,
      })
      const texture = device.createTexture({ label: 'glass dirt', size: { width: size.width, height: size.height }, format: FORMAT, usage })
      const view = texture.createView()
      device.queue.writeBuffer(uniforms, 0, new Float32Array([size.width, size.height, size.unit, 0]))
      drawFullscreen(encoder, { label: 'glass dirt', target: view, pipeline, bindGroup })
      baked = { texture, view }
      return view
    },
    dispose() {
      release()
      clean.destroy()
      uniforms.destroy()
    },
  }
}

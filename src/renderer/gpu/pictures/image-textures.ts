import type { ScreenImage } from '../../contracts/pictures'
import { originOf } from '../../images/bitmap-origin'
import mipmapWgsl from './mipmap.wgsl?raw'
import { fitTone, type Tone } from './picture-tone'

const FORMAT = 'rgba8unorm-srgb'
/** Memory for pictures that are not on the screen just now, so that scrolling back does not load them again. */
const MAX_IDLE_BYTES = 64 * 1024 * 1024
/** A copy this small shows all there is to know about the exposure. */
const TONE_SIDE = 64

export interface ImageTexture {
  readonly view: GPUTextureView
  readonly tone: Tone
}

interface Entry extends ImageTexture {
  readonly texture: GPUTexture
  readonly bytes: number
}

export interface ImageTextures {
  /** Null when the picture cannot be had any more. */
  get(encoder: GPUCommandEncoder, image: ScreenImage): ImageTexture | null
  /** Frees what is neither on the screen nor worth keeping. */
  keep(images: readonly ScreenImage[]): void
  dispose(): void
}

function measureTone(source: ImageBitmap): Tone {
  const context = new OffscreenCanvas(TONE_SIDE, TONE_SIDE).getContext('2d', { willReadFrequently: true })
  if (context === null) return fitTone(new Uint8ClampedArray(0))
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, TONE_SIDE, TONE_SIDE)
  return fitTone(context.getImageData(0, 0, TONE_SIDE, TONE_SIDE).data)
}

/** Pictures on the GPU with all their smaller versions, by the id of the picture. */
export async function createImageTextures(device: GPUDevice): Promise<ImageTextures> {
  const module = device.createShaderModule({ label: 'mipmap', code: mipmapWgsl })
  const pipeline = await device.createRenderPipelineAsync({
    label: 'mipmap', layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: FORMAT }] }, primitive: { topology: 'triangle-list' },
  })
  const sampler = device.createSampler({ label: 'mipmap', magFilter: 'linear', minFilter: 'linear' })
  const tones = new WeakMap<ImageBitmap, Tone>()
  const toneOf = (source: ImageBitmap): Tone => {
    const whole = originOf(source)
    const known = tones.get(whole)
    if (known !== undefined) return known
    // The whole picture may have been closed since.
    const measured = whole.width > 0 ? whole : source
    const tone = measureTone(measured)
    tones.set(whole, tone)
    return tone
  }
  /** Least recently used first. */
  const entries = new Map<number, Entry>()

  const load = (encoder: GPUCommandEncoder, { id, source }: ScreenImage): Entry | null => {
    const { width, height } = source
    // A closed bitmap has no size.
    if (width === 0 || height === 0) return null
    const mipLevelCount = 1 + Math.floor(Math.log2(Math.max(width, height)))
    const texture = device.createTexture({
      label: `image ${id}`, size: { width, height }, format: FORMAT, mipLevelCount,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    })
    device.queue.copyExternalImageToTexture({ source }, { texture, premultipliedAlpha: true }, { width, height })
    for (let level = 1; level < mipLevelCount; level += 1) {
      const pass = encoder.beginRenderPass({
        label: 'mipmap',
        colorAttachments: [{ view: texture.createView({ baseMipLevel: level, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
      })
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: texture.createView({ baseMipLevel: level - 1, mipLevelCount: 1 }) }, { binding: 1, resource: sampler }],
      }))
      pass.draw(3)
      pass.end()
    }
    return { texture, view: texture.createView(), tone: toneOf(source), bytes: Math.ceil((width * height * 4 * 4) / 3) }
  }

  return {
    get(encoder, image) {
      const entry = entries.get(image.id) ?? load(encoder, image)
      if (entry === null) return null
      entries.delete(image.id)
      entries.set(image.id, entry)
      return entry
    },
    keep(images) {
      const shown = new Set(images.map(({ id }) => id))
      let idle = 0
      for (const [id, { texture, bytes }] of [...entries].reverse()) {
        if (shown.has(id)) continue
        if (idle + bytes <= MAX_IDLE_BYTES) {
          idle += bytes
          continue
        }
        texture.destroy()
        entries.delete(id)
      }
    },
    dispose() {
      for (const { texture } of entries.values()) texture.destroy()
      entries.clear()
    },
  }
}

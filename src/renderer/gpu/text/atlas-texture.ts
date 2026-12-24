import type { AtlasStore, GlyphImage } from './glyph-atlas'

const FORMAT: GPUTextureFormat = 'rgba8unorm-srgb'

/** The atlas pages as layers of one texture. */
export class AtlasTexture implements AtlasStore {
  readonly #device: GPUDevice
  readonly #pageSize: number
  #texture: GPUTexture
  #view: GPUTextureView

  constructor(device: GPUDevice, pageSize: number) {
    this.#device = device
    this.#pageSize = pageSize
    this.#texture = this.#create(1)
    this.#view = this.#texture.createView({ dimension: '2d-array' })
  }

  /** Another object after every grow(). */
  get view(): GPUTextureView {
    return this.#view
  }

  grow(pages: number): void {
    const previous = this.#texture
    if (pages <= previous.depthOrArrayLayers) return
    this.#texture = this.#create(pages)
    this.#view = this.#texture.createView({ dimension: '2d-array' })
    const encoder = this.#device.createCommandEncoder({ label: 'grow glyph atlas' })
    encoder.copyTextureToTexture({ texture: previous }, { texture: this.#texture }, [this.#pageSize, this.#pageSize, previous.depthOrArrayLayers])
    this.#device.queue.submit([encoder.finish()])
    previous.destroy()
  }

  upload(page: number, x: number, y: number, { width, height, pixels }: GlyphImage): void {
    this.#device.queue.writeTexture({ texture: this.#texture, origin: [x, y, page] }, pixels, { bytesPerRow: width * 4 }, [width, height])
  }

  destroy(): void {
    this.#texture.destroy()
  }

  #create(pages: number): GPUTexture {
    return this.#device.createTexture({
      label: 'glyph atlas',
      size: [this.#pageSize, this.#pageSize, pages],
      format: FORMAT,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    })
  }
}

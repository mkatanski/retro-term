import { DEFAULT_SETTINGS } from '@shared/settings'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeLayout } from '../../chassis/layout'
import type { ScreenImage } from '../../contracts/pictures'
import type { PassContext, PicturePass, RenderInput } from '../../contracts/render'
import { createPicturePass } from './picture-pass'

interface FakeTexture {
  readonly label: string
  destroyed: boolean
}

/** A device that does nothing but remember its textures. */
function fakeDevice(): { device: GPUDevice; images: () => string[] } {
  const textures: FakeTexture[] = []
  const quiet = (): object => new Proxy({}, { get: (_, name) => (name === 'then' ? undefined : quiet) })
  const device = {
    queue: quiet(),
    createShaderModule: quiet, createSampler: quiet, createBindGroup: quiet,
    createRenderPipelineAsync: () => Promise.resolve({ getBindGroupLayout: quiet }),
    createBuffer: ({ size }: GPUBufferDescriptor) => ({ size, destroy: () => undefined }),
    createTexture: ({ label = '', size }: GPUTextureDescriptor) => {
      const texture = { label, destroyed: false, ...(size as GPUExtent3DDict), createView: () => ({}), destroy: () => { texture.destroyed = true } }
      textures.push(texture)
      return texture
    },
  }
  return {
    device: device as unknown as GPUDevice,
    images: () => textures.filter(({ label, destroyed }) => label.startsWith('image') && !destroyed).map(({ label }) => label),
  }
}

const image = (id: number, side: number): ScreenImage =>
  ({ id, source: { width: side, height: side, close: () => undefined }, x: 0, y: 0, width: 100, height: 100, revealed: 1 })

const TEXT = {} as GPUTextureView

describe('PicturePass', () => {
  let pass: PicturePass
  let gpu: ReturnType<typeof fakeDevice>
  const encode = (images: readonly ScreenImage[]): GPUTextureView => {
    const input = { settings: DEFAULT_SETTINGS, vectors: null, images, plates: [] } as unknown as RenderInput
    const encoder = { beginRenderPass: () => new Proxy({}, { get: () => () => undefined }) }
    return pass.encode({ encoder, input } as unknown as PassContext, TEXT)
  }

  beforeEach(async () => {
    vi.stubGlobal('GPUTextureUsage', {})
    vi.stubGlobal('GPUBufferUsage', {})
    vi.stubGlobal('OffscreenCanvas', class {
      getContext(): null {
        return null
      }
    })
    gpu = fakeDevice()
    pass = await createPicturePass(gpu.device)
    pass.resize(computeLayout({ width: 1280, height: 960 }), 2)
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('leaves the text alone when there is nothing to add', () => {
    expect(encode([])).toBe(TEXT)
    expect(encode([image(1, 10)])).not.toBe(TEXT)
  })

  it('NFR-09: keeps small pictures for a while, but frees large ones when the last picture leaves the screen', () => {
    encode([image(1, 100), image(2, 4096), image(3, 4096)])
    expect(gpu.images()).toEqual(['image 1', 'image 2', 'image 3'])
    encode([image(1, 100)])
    expect(gpu.images()).toEqual(['image 1'])
    encode([image(1, 100), image(4, 4096)])
    expect(encode([])).toBe(TEXT)
    expect(gpu.images()).toEqual(['image 1'])
  })

  it('frees everything in the end', () => {
    encode([image(1, 100)])
    pass.dispose()
    expect(gpu.images()).toEqual([])
  })
})

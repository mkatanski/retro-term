import type { Settings } from '@shared/settings'
import type { ScreenImage } from '../../contracts/pictures'
import { LIGHT_FORMAT } from '../gpu-device'
import { PHOSPHORS } from '../phosphor'
import { createImageTextures, type ImageTexture } from './image-textures'
import imagesWgsl from './images.wgsl?raw'
import { lightCurve } from './picture-tone'

const CURVE_POINTS = 33
const SCREEN_FLOATS = 8 + CURVE_POINTS * 4
const PICTURE_FLOATS = 16
const FIRST_CAPACITY = 16

/** A picture nearer to its end than this is complete. */
const COMPLETE = 0.9999

const WHOLE = { x: 0, y: 0, width: 1, height: 1 }

const OVER: GPUBlendState = {
  color: { operation: 'add', srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { operation: 'add', srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
}

export interface PaintArea {
  /** Device px of the light texture. */
  readonly width: number
  readonly height: number
  readonly dpr: number
  /** One font pixel in device px. */
  readonly pixel: number
  /** The cells of the text, device px: pictures are cut off where the text ends. */
  readonly clip: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
}

export interface ImagePainter {
  /** Loads what is new. Has to be called before the pass that paint() draws into. */
  prepare(encoder: GPUCommandEncoder, images: readonly ScreenImage[], area: PaintArea, settings: Settings): void
  /** For frames without pictures: frees the ones that are not worth keeping. */
  rest(): void
  /** Draws the prepared pictures, later ones on top. */
  paint(pass: GPURenderPassEncoder): void
  dispose(): void
}

export async function createImagePainter(device: GPUDevice): Promise<ImagePainter> {
  const module = device.createShaderModule({ label: 'images', code: imagesWgsl })
  const [textures, pipeline] = await Promise.all([
    createImageTextures(device),
    device.createRenderPipelineAsync({
      label: 'images', layout: 'auto', vertex: { module },
      fragment: { module, targets: [{ format: LIGHT_FORMAT, blend: OVER }] }, primitive: { topology: 'triangle-strip' },
    }),
  ])
  const sampler = device.createSampler({ label: 'images', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' })
  const screen = device.createBuffer({ label: 'images', size: SCREEN_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const createPictureBuffer = (count: number): GPUBuffer =>
    device.createBuffer({ label: 'image list', size: count * PICTURE_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
  let pictures = createPictureBuffer(FIRST_CAPACITY)
  let prepared: { readonly textures: readonly ImageTexture[]; readonly clip: PaintArea['clip'] } | null = null

  return {
    prepare(encoder, images, { width, height, dpr, pixel, clip }, { phosphor: id }) {
      textures.keep(images)
      const loaded = images.flatMap((image) => {
        const texture = textures.get(encoder, image)
        return texture === null ? [] : [{ image, texture }]
      })
      prepared = { textures: loaded.map(({ texture }) => texture), clip }
      if (loaded.length === 0) return

      const phosphor = PHOSPHORS[id]
      const curve = lightCurve(phosphor, CURVE_POINTS).flatMap((light) => [...light, 0])
      device.queue.writeBuffer(screen, 0, new Float32Array([width, height, pixel, phosphor.monochrome ? 1 : 0, ...phosphor.hot, 1, ...curve]))
      const list = new Float32Array(loaded.flatMap(({ image, texture: { tone } }) => {
        const { x, y, width: wide, height: tall } = image.part ?? WHOLE
        const drawn = image.revealed >= COMPLETE ? image.height + 1 : image.revealed * image.height
        return [
          image.x * dpr, image.y * dpr, image.width * dpr, image.height * dpr, tone.black, tone.white, tone.gamma, tone.peak, drawn * dpr, image.id % 1024, 0, 0,
          x, y, wide, tall,
        ]
      }))
      if (pictures.size < list.byteLength) {
        pictures.destroy()
        pictures = createPictureBuffer(loaded.length * 2)
      }
      device.queue.writeBuffer(pictures, 0, list)
    },

    rest() {
      textures.keep([])
    },

    paint(pass) {
      if (prepared === null || prepared.textures.length === 0) return
      const { clip } = prepared
      pass.setPipeline(pipeline)
      pass.setScissorRect(clip.x, clip.y, clip.width, clip.height)
      pass.setBindGroup(0, device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: screen } }, { binding: 1, resource: { buffer: pictures } }, { binding: 2, resource: sampler }],
      }))
      let bound: GPUTextureView | null = null
      prepared.textures.forEach(({ view }, index) => {
        // Pieces of one picture follow each other.
        if (view !== bound) pass.setBindGroup(1, device.createBindGroup({ layout: pipeline.getBindGroupLayout(1), entries: [{ binding: 0, resource: view }] }))
        bound = view
        pass.draw(4, 1, 0, index)
      })
      prepared = null
    },

    dispose() {
      textures.dispose()
      screen.destroy()
      pictures.destroy()
    },
  }
}

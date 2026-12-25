import type { ChassisLayout } from '../../chassis/layout'
import { STROKE_FLOATS } from '../../contracts/pictures'
import type { PicturePass } from '../../contracts/render'
import { LIGHT_FORMAT } from '../gpu-device'
import { lightTextureSize } from '../light-texture'
import { PHOSPHORS } from '../phosphor'
import { cellBox, computeGridMetrics } from '../text'
import copyWgsl from './copy.wgsl?raw'
import { createImagePainter, type PaintArea } from './image-painter'
import { createPlatePainter } from './plate-painter'
import strokesWgsl from './strokes.wgsl?raw'

const TUBE_FLOATS = 16
/** The brightest of two lights shows: drawing the same spot twice does not make it brighter. */
const BRIGHTEST: GPUBlendState = {
  color: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
  alpha: { operation: 'max', srcFactor: 'one', dstFactor: 'one' },
}

interface Target {
  readonly texture: GPUTexture
  readonly view: GPUTextureView
  readonly layout: ChassisLayout
  readonly dpr: number
}

function paintArea({ texture: { width, height }, layout, dpr }: Target, fontSize: number): PaintArea {
  const { cols, rows, cellWidth, cellHeight, originX, originY } = computeGridMetrics(layout.screen, fontSize, dpr, layout.scale)
  const x = Math.min(width - 1, Math.round(originX * dpr))
  const y = Math.min(height - 1, Math.round(originY * dpr))
  return {
    width, height, dpr, pixel: cellBox(fontSize, dpr).pixel,
    clip: { x, y, width: Math.min(width - x, Math.round(cols * cellWidth * dpr)), height: Math.min(height - y, Math.round(rows * cellHeight * dpr)) },
  }
}

/** Adds images and strokes to the light of the text, in a texture of its own. */
export async function createPicturePass(device: GPUDevice): Promise<PicturePass> {
  const copyModule = device.createShaderModule({ label: 'picture copy', code: copyWgsl })
  const strokeModule = device.createShaderModule({ label: 'strokes', code: strokesWgsl })
  const [painter, plate, copy, stroke] = await Promise.all([
    createImagePainter(device),
    createPlatePainter(device),
    device.createRenderPipelineAsync({
      label: 'picture copy', layout: 'auto', vertex: { module: copyModule },
      fragment: { module: copyModule, targets: [{ format: LIGHT_FORMAT, blend: BRIGHTEST }] }, primitive: { topology: 'triangle-list' },
    }),
    device.createRenderPipelineAsync({
      label: 'strokes', layout: 'auto', vertex: { module: strokeModule },
      fragment: { module: strokeModule, targets: [{ format: LIGHT_FORMAT, blend: BRIGHTEST }] }, primitive: { topology: 'triangle-strip' },
    }),
  ])
  const uniforms = device.createBuffer({ label: 'picture', size: TUBE_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const createStrokeBuffer = (size: number): GPUBuffer =>
    device.createBuffer({ label: 'strokes', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
  let strokeBuffer = createStrokeBuffer(256 * STROKE_FLOATS * 4)
  let target: Target | null = null

  return {
    resize(layout, dpr) {
      const { width, height } = lightTextureSize(layout.screen, dpr)
      if (target?.texture.width === width && target.texture.height === height) {
        target = { ...target, layout, dpr }
        return
      }
      target?.texture.destroy()
      const texture = device.createTexture({
        label: 'picture', size: { width, height }, format: LIGHT_FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
      target = { texture, view: texture.createView(), layout, dpr }
    },

    encode({ encoder, input }, text) {
      const { vectors, images, plates, settings } = input
      const strokes = vectors?.count ?? 0
      if (images.length === 0) painter.rest()
      if (strokes === 0 && images.length === 0) return text
      if (target === null) throw new Error('PicturePass.resize() must be called before encode()')
      const { texture, view, dpr } = target
      if (vectors !== null && strokes > 0) {
        const { text: plain, hot, dim } = PHOSPHORS[settings.phosphor]
        device.queue.writeBuffer(uniforms, 0, new Float32Array([texture.width, texture.height, dpr, 0, ...plain, 1, ...hot, 1, ...dim, 1]))
        const floats = strokes * STROKE_FLOATS
        if (strokeBuffer.size < floats * 4) {
          strokeBuffer.destroy()
          strokeBuffer = createStrokeBuffer(vectors.strokes.byteLength)
        }
        device.queue.writeBuffer(strokeBuffer, 0, vectors.strokes, 0, floats)
      }
      if (images.length > 0) painter.prepare(encoder, images, paintArea(target, settings.fontSize), settings)

      const pass = encoder.beginRenderPass({
        label: 'picture', colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      })
      if (images.length > 0) {
        painter.paint(pass)
        plate.paint(pass, plates, { width: texture.width, height: texture.height, dpr })
        pass.setScissorRect(0, 0, texture.width, texture.height)
      }
      pass.setPipeline(copy)
      pass.setBindGroup(0, device.createBindGroup({ layout: copy.getBindGroupLayout(0), entries: [{ binding: 0, resource: text }] }))
      pass.draw(3)
      if (strokes > 0) {
        pass.setPipeline(stroke)
        pass.setBindGroup(0, device.createBindGroup({
          layout: stroke.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: uniforms } }, { binding: 1, resource: { buffer: strokeBuffer } }],
        }))
        pass.draw(4, strokes)
      }
      pass.end()
      return view
    },

    dispose() {
      target?.texture.destroy()
      painter.dispose()
      strokeBuffer.destroy()
      uniforms.destroy()
    },
  }
}

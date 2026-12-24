import '@fontsource/vt323/latin-400.css'
import '@fontsource/vt323/latin-ext-400.css'
import type { ChassisLayout, Size } from '../../../chassis/layout'
import crtGeometryWgsl from '../../crt-geometry.wgsl?raw'
import frameWgsl from '../../frame.wgsl?raw'
import { LIGHT_FORMAT } from '../../gpu-device'
import { createFullscreenPipeline, drawFullscreen } from '../fullscreen-pipeline'
import standInsWgsl from './stand-ins.wgsl?raw'

/** VT323: 12.5 font pixels per em, 5 across a cell; rows of 1.06 em as in the reference. */
const FONT_PIXELS_PER_EM = 12.5
const CELL_FONT_PIXELS = 5
const ROW_EMS = 1.06
/** The reference's text block starts about 50 reference px inside the glass. */
const TEXT_INSET = 50

export interface StandIns {
  /** Redraws the stand-in text; an empty string is an erased row. */
  setText(lines: readonly string[]): void
  /** Encodes both stand-in passes. */
  encode(encoder: GPUCommandEncoder): { text: GPUTextureView; chassis: GPUTextureView }
  dispose(): void
}

export interface StandInOptions {
  readonly device: GPUDevice
  readonly frame: GPUBuffer
  readonly layout: ChassisLayout
  readonly dpr: number
  readonly lightSize: Size
  /** Device px per font pixel; whole, so the letters stay sharp. */
  readonly fontPixel: number
}

/** Text drawn with a 2D canvas in VT323 and a flat grey chassis with a hole, for the CRT lab scenes. */
export async function createStandIns(options: StandInOptions): Promise<StandIns> {
  const { device, frame, layout, dpr, lightSize, fontPixel } = options
  const em = FONT_PIXELS_PER_EM * fontPixel
  await document.fonts.load(`${em}px VT323`, 'Aąż')

  const canvas = document.createElement('canvas')
  canvas.width = lightSize.width
  canvas.height = lightSize.height
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('No 2D context for the stand-in text')

  const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
  const glyphs = device.createTexture({ label: 'stand-in glyphs', size: lightSize, format: 'rgba8unorm', usage: usage | GPUTextureUsage.COPY_DST })
  const text = device.createTexture({ label: 'stand-in text', size: lightSize, format: LIGHT_FORMAT, usage })
  const chassis = device.createTexture({
    label: 'stand-in chassis',
    size: { width: Math.max(1, Math.round(layout.window.width * dpr)), height: Math.max(1, Math.round(layout.window.height * dpr)) },
    format: LIGHT_FORMAT,
    usage,
  })
  const textView = text.createView()
  const chassisView = chassis.createView()

  const { body, recess } = layout
  const uniforms = device.createBuffer({ label: 'stand-in', size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  device.queue.writeBuffer(uniforms, 0, new Float32Array([
    body.x * dpr, body.y * dpr, body.width * dpr, body.height * dpr,
    recess.x * dpr, recess.y * dpr, recess.width * dpr, recess.height * dpr,
    body.radius * dpr, recess.radius * dpr, 0, 0,
  ]))

  const bindLayout = device.createBindGroupLayout({
    label: 'stand-in',
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ],
  })
  const shared = { prelude: [frameWgsl, crtGeometryWgsl], fragment: standInsWgsl, format: LIGHT_FORMAT, layout: bindLayout } as const
  const textPipeline = createFullscreenPipeline(device, { ...shared, label: 'stand-in text', entryPoint: 'text_stand_in' })
  const chassisPipeline = createFullscreenPipeline(device, { ...shared, label: 'stand-in chassis', entryPoint: 'chassis_stand_in' })
  const bindGroup = device.createBindGroup({
    label: 'stand-in',
    layout: bindLayout,
    entries: [
      { binding: 0, resource: { buffer: frame } },
      { binding: 1, resource: { buffer: uniforms } },
      { binding: 2, resource: device.createSampler({ magFilter: 'nearest', minFilter: 'nearest' }) },
      { binding: 3, resource: glyphs.createView() },
    ],
  })

  const inset = Math.round(TEXT_INSET * layout.scale * dpr)
  const rowHeight = Math.round(ROW_EMS * em)

  return {
    setText(lines) {
      context.fillStyle = '#000'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.fillStyle = '#fff'
      context.font = `${em}px VT323`
      context.textBaseline = 'alphabetic'
      lines.forEach((line, row) => {
        const baseline = inset + row * rowHeight + Math.round(em * 0.8)
        ;[...line].forEach((char, col) => {
          context.fillText(char, inset + col * CELL_FONT_PIXELS * fontPixel, baseline)
        })
      })
      device.queue.copyExternalImageToTexture({ source: canvas }, { texture: glyphs }, lightSize)
    },
    encode(encoder) {
      drawFullscreen(encoder, { label: 'stand-in text', target: textView, pipeline: textPipeline, bindGroup })
      drawFullscreen(encoder, { label: 'stand-in chassis', target: chassisView, pipeline: chassisPipeline, bindGroup })
      return { text: textView, chassis: chassisView }
    },
    dispose() {
      glyphs.destroy()
      text.destroy()
      chassis.destroy()
      uniforms.destroy()
    },
  }
}

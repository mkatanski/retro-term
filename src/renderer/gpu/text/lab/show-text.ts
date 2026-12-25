import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from '@shared/settings'
import { computeLayout, type ChassisLayout } from '../../../chassis/layout'
import type { CellGrid, CursorState } from '../../../contracts/cell-grid'
import { PLAIN_SCENE, UNTOUCHED, type RenderInput, type TextPass } from '../../../contracts/render'
import { STEADY_SIGNAL } from '../../../contracts/signal'
import type { LabContext } from '../../../lab/lab-scene'
import { PHOSPHORS } from '../../phosphor'
import { createTextPass } from '../text-pass'
import blitWgsl from './blit.wgsl?raw'

export const NO_CURSOR: CursorState = { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 }

export interface TextFrame {
  readonly cursor?: CursorState
  readonly time?: number
  readonly settings?: Partial<Settings>
}

/** sRGB as shown, 4 bytes per device px. */
export interface Pixels {
  readonly width: number
  readonly height: number
  readonly data: Uint8Array
}

export interface TextLab {
  readonly pass: TextPass
  readonly settings: Settings
  /** Draws a frame on the canvas. */
  show(grid: CellGrid, frame?: TextFrame): void
  /** Draws a frame into memory. */
  read(grid: CellGrid, frame?: TextFrame): Promise<Pixels>
}

const PIXEL_FORMAT: GPUTextureFormat = 'rgba8unorm'

/** A layout whose glass fills the whole canvas, so the lab shows the text texture 1:1. */
function fullGlassLayout(width: number, height: number): ChassisLayout {
  return { ...computeLayout({ width, height }), screen: { x: 0, y: 0, width, height, radius: 0 } }
}

/**
 * Options from the query string: phosphor, font, effects, raster=1 to add the glow of the bare tube, and dpr=1 to
 * see a low-resolution display in the top-left corner.
 */
export async function createTextLab({ gpu, canvas, width, height, params, ...context }: LabContext): Promise<TextLab> {
  const { device, format } = gpu
  const dpr = Number(params.get('dpr') ?? context.dpr)
  const settings = sanitizeSettings({ ...DEFAULT_SETTINGS, phosphor: params.get('phosphor'), effects: params.get('effects'), fontSize: Number(params.get('font')) })
  const pass = await createTextPass(device, settings.fontSize)
  pass.resize(fullGlassLayout(width, height), dpr)

  const module = device.createShaderModule({ label: 'lab blit', code: blitWgsl })
  const createPipeline = (target: GPUTextureFormat): Promise<GPURenderPipeline> =>
    device.createRenderPipelineAsync({
      layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: target }] }, primitive: { topology: 'triangle-list' },
    })
  const [toCanvas, toMemory] = await Promise.all([createPipeline(format), createPipeline(PIXEL_FORMAT)])
  const raster = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  // The text pass has uniforms of its own; this buffer only satisfies the contract.
  const frameUniforms = device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM })

  const draw = (encoder: GPUCommandEncoder, pipeline: GPURenderPipeline, target: GPUTexture, grid: CellGrid, frame: TextFrame): void => {
    const input: RenderInput = {
      time: frame.time ?? 0,
      grid,
      cursor: frame.cursor ?? NO_CURSOR,
      settings: { ...settings, ...frame.settings },
      signal: STEADY_SIGNAL,
      leds: { power: 1, activity: 0, fault: 0, call: 0 },
      ...PLAIN_SCENE,
      controls: UNTOUCHED,
      reducedMotion: false,
    }
    const light = pass.encode({ device, encoder, frame: frameUniforms, input, dt: 1 / 60 })
    const glow = params.get('raster') === '1' ? PHOSPHORS[input.settings.phosphor].rasterCentre : [0, 0, 0]
    device.queue.writeBuffer(raster, 0, new Float32Array([...glow, 0]))
    const blit = encoder.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }] })
    blit.setPipeline(pipeline)
    blit.setBindGroup(0, device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: light }, { binding: 1, resource: { buffer: raster } }],
    }))
    blit.draw(3)
    blit.end()
  }

  return {
    pass,
    settings,
    show(grid, frame = {}) {
      const encoder = device.createCommandEncoder()
      draw(encoder, toCanvas, gpu.context.getCurrentTexture(), grid, frame)
      device.queue.submit([encoder.finish()])
    },
    async read(grid, frame = {}) {
      const size = { width: canvas.width, height: canvas.height }
      const target = device.createTexture({ size, format: PIXEL_FORMAT, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC })
      const bytesPerRow = Math.ceil((size.width * 4) / 256) * 256
      const buffer = device.createBuffer({ size: bytesPerRow * size.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })
      const encoder = device.createCommandEncoder()
      draw(encoder, toMemory, target, grid, frame)
      encoder.copyTextureToBuffer({ texture: target }, { buffer, bytesPerRow }, size)
      device.queue.submit([encoder.finish()])
      await buffer.mapAsync(GPUMapMode.READ)
      const padded = new Uint8Array(buffer.getMappedRange())
      const data = new Uint8Array(size.width * size.height * 4)
      for (let y = 0; y < size.height; y++) data.set(padded.subarray(y * bytesPerRow, y * bytesPerRow + size.width * 4), y * size.width * 4)
      buffer.destroy()
      target.destroy()
      return { ...size, data }
    },
  }
}

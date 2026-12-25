import type { EffectLevel } from '@shared/settings'
import type { ChassisLayout } from '../../chassis/layout'
import type { CellGrid, CursorState } from '../../contracts/cell-grid'
import type { GridMetrics, PassContext, RenderInput, TextPass } from '../../contracts/render'
import { LIGHT_FORMAT } from '../gpu-device'
import { lightTextureSize } from '../light-texture'
import { PHOSPHORS, type Phosphor } from '../phosphor'
import { AtlasTexture } from './atlas-texture'
import { CELL_BYTES, CellPacker } from './cell-buffer'
import { FreshnessTracker } from './freshness'
import { GlyphAtlas } from './glyph-atlas'
import { GlyphRasterizer } from './glyph-rasterizer'
import { cellBox, computeGridMetrics, type CellBox } from './grid-metrics'
import { packTextParams, PARAM_FLOATS } from './text-params'
import { createTextPipelines, type TextPipelines } from './text-pipelines'
import { loadVt323 } from './vt323-font'

const ATLAS_PAGE = 1024
/** 64 MB of glyphs before old ones are dropped. */
const ATLAS_PAGE_LIMIT = 16
const FLASH_AMOUNT: Readonly<Record<EffectLevel, number>> = { off: 0, subtle: 0.5, full: 1 }

interface Screen {
  readonly layout: ChassisLayout
  readonly dpr: number
}

/** What the cell buffer on the GPU was made from. */
interface Upload {
  readonly grid: CellGrid
  readonly revision: number
  readonly phosphor: Phosphor
  readonly ligatures: boolean
  readonly cursorAt: number
  readonly packedAt: number
  readonly youngest: number
  readonly blinking: boolean
}

/** The cell that must show its own letter. Only signs of several cells ask for it, so without them it is none. */
const cursorCell = ({ cols }: CellGrid, { visible, row, col }: CursorState, ligatures: boolean): number => (ligatures && visible ? row * cols + col : -1)

class GpuTextPass implements TextPass {
  readonly #device: GPUDevice
  readonly #pipelines: TextPipelines
  readonly #rasterizer: GlyphRasterizer
  readonly #texture: AtlasTexture
  readonly #atlas: GlyphAtlas
  readonly #packer = new CellPacker()
  readonly #params = new Float32Array(PARAM_FLOATS)
  readonly #drawnParams = new Float32Array(PARAM_FLOATS)
  readonly #paramBuffer: GPUBuffer
  #cellBuffer: GPUBuffer
  #bindings: { readonly group: GPUBindGroup; readonly atlas: GPUTextureView; readonly cells: GPUBuffer } | null = null
  #freshness = new FreshnessTracker()
  #fontSize: number
  #box: CellBox
  #screen: Screen | null = null
  #metrics: GridMetrics = { cols: 1, rows: 1, cellWidth: 1, cellHeight: 1, originX: 0, originY: 0 }
  #target: GPUTexture | null = null
  #targetView: GPUTextureView | null = null
  #upload: Upload | null = null
  /** True when the target does not show the current cells. */
  #stale = true

  constructor(device: GPUDevice, pipelines: TextPipelines, fontSize: number) {
    this.#device = device
    this.#pipelines = pipelines
    this.#fontSize = fontSize
    this.#box = cellBox(fontSize, 1)
    this.#rasterizer = new GlyphRasterizer(this.#box)
    this.#texture = new AtlasTexture(device, ATLAS_PAGE)
    this.#atlas = new GlyphAtlas({
      pageSize: ATLAS_PAGE,
      pageLimit: ATLAS_PAGE_LIMIT,
      store: this.#texture,
      draw: (request) => this.#rasterizer.draw(request),
    })
    this.#paramBuffer = device.createBuffer({ label: 'text params', size: PARAM_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    this.#cellBuffer = this.#createCellBuffer(1)
  }

  get metrics(): GridMetrics {
    return this.#metrics
  }

  resize(layout: ChassisLayout, dpr: number): void {
    this.#screen = { layout, dpr }
    const { width, height } = lightTextureSize(layout.screen, dpr)
    if (this.#target?.width !== width || this.#target.height !== height) {
      this.#target?.destroy()
      this.#target = this.#device.createTexture({
        label: 'text',
        size: [width, height],
        format: LIGHT_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
      this.#targetView = this.#target.createView()
      this.#stale = true
    }
    this.#measure()
  }

  setFontSize(fontSize: number): void {
    this.#fontSize = fontSize
    this.#measure()
  }

  encode({ encoder, input }: PassContext): GPUTextureView {
    if (this.#screen === null || this.#target === null || this.#targetView === null) throw new Error('TextPass.resize() must be called before encode()')
    const upload = this.#updateCells(input)
    this.#packParams(input, upload, this.#screen.dpr, this.#target)
    if (!this.#stale && this.#params.every((value, index) => value === this.#drawnParams[index])) return this.#targetView

    this.#device.queue.writeBuffer(this.#paramBuffer, 0, this.#params)
    this.#drawnParams.set(this.#params)
    this.#stale = false
    const pass = encoder.beginRenderPass({
      label: 'text',
      colorAttachments: [{ view: this.#targetView, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    })
    pass.setBindGroup(0, this.#bindGroup())
    pass.setPipeline(this.#pipelines.field)
    pass.draw(3)
    pass.setPipeline(this.#pipelines.glyphs)
    pass.draw(4, input.grid.cols * input.grid.rows)
    pass.end()
    return this.#targetView
  }

  dispose(): void {
    this.#target?.destroy()
    this.#texture.destroy()
    this.#cellBuffer.destroy()
    this.#paramBuffer.destroy()
  }

  #measure(): void {
    if (this.#screen === null) return
    const { layout, dpr } = this.#screen
    this.#metrics = computeGridMetrics(layout.screen, this.#fontSize, dpr, layout.scale)
    const box = cellBox(this.#fontSize, dpr)
    if (box.pixel === this.#box.pixel) return
    this.#box = box
    this.#rasterizer.setBox(box)
    this.#atlas.clear()
    this.#upload = null
  }

  /** Rewrites the cell buffer when the text, its colours or its glyphs changed. */
  #updateCells({ grid, cursor, settings, time }: RenderInput): Upload {
    const phosphor = PHOSPHORS[settings.phosphor]
    const { ligatures } = settings
    const cursorAt = cursorCell(grid, cursor, ligatures)
    const current = this.#upload
    const isSameText = current?.grid === grid && current.revision === grid.revision
    if (isSameText && current.phosphor === phosphor && current.ligatures === ligatures && current.cursorAt === cursorAt) return current

    if (current?.grid !== grid) this.#freshness = new FreshnessTracker()
    if (!isSameText) this.#freshness.observe(grid)
    const packed = this.#atlas.collect((glyphFor) =>
      this.#packer.pack({ grid, phosphor, ageOf: (changedAt) => this.#freshness.age(changedAt, time), glyphFor, ligatures, cursorAt }))
    const bytes = packed.count * CELL_BYTES
    if (this.#cellBuffer.size < bytes) {
      this.#cellBuffer.destroy()
      this.#cellBuffer = this.#createCellBuffer(packed.count)
    }
    this.#device.queue.writeBuffer(this.#cellBuffer, 0, packed.data, 0, bytes)
    this.#upload = { grid, revision: grid.revision, phosphor, ligatures, cursorAt, packedAt: time, youngest: packed.youngest, blinking: packed.blinking }
    this.#stale = true
    return this.#upload
  }

  #packParams({ grid, cursor, settings, time, reducedMotion }: RenderInput, upload: Upload, dpr: number, target: GPUTexture): void {
    const { originX, originY } = this.#metrics
    packTextParams(this.#params, {
      target: { width: target.width, height: target.height },
      origin: { x: Math.round(originX * dpr), y: Math.round(originY * dpr) },
      box: this.#box,
      grid,
      cursor,
      phosphor: upload.phosphor,
      time,
      packedAt: upload.packedAt,
      youngest: upload.youngest,
      blinking: upload.blinking,
      flash: FLASH_AMOUNT[settings.effects],
      reducedMotion,
    })
  }

  #bindGroup(): GPUBindGroup {
    const { view: atlas } = this.#texture
    const cells = this.#cellBuffer
    if (this.#bindings === null || this.#bindings.atlas !== atlas || this.#bindings.cells !== cells) {
      const group = this.#device.createBindGroup({
        label: 'text',
        layout: this.#pipelines.layout,
        entries: [
          { binding: 0, resource: { buffer: this.#paramBuffer } },
          { binding: 1, resource: { buffer: cells } },
          { binding: 2, resource: atlas },
        ],
      })
      this.#bindings = { group, atlas, cells }
    }
    return this.#bindings.group
  }

  #createCellBuffer(count: number): GPUBuffer {
    return this.#device.createBuffer({ label: 'text cells', size: count * CELL_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
  }
}

/** Loads the font and builds the pipelines. Call resize() before the first encode(). */
export async function createTextPass(device: GPUDevice, fontSize: number): Promise<TextPass> {
  const [pipelines] = await Promise.all([createTextPipelines(device), loadVt323()])
  return new GpuTextPass(device, pipelines, fontSize)
}

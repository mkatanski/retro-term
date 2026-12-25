import type { Settings } from '@shared/settings'
import { nextView } from '../../../app/view'
import type { Rect, Size } from '../../../chassis/layout'
import type { CellGrid } from '../../../contracts/cell-grid'
import { PLAIN_SCENE, UNTOUCHED, type GridMetrics, type RenderInput } from '../../../contracts/render'
import { STEADY_SIGNAL } from '../../../contracts/signal'
import { createRenderer } from '../../renderer'

const MONITOR = { width: 1280, height: 960 }
const DPR = 2

/** The complete monitor on a canvas of its own, frame by frame on a clock the scene owns. */
export interface TubeLab {
  readonly canvas: HTMLCanvasElement
  readonly metrics: GridMetrics
  /** Changes the size of the window, CSS px; takes effect with the next draw(). */
  resize(window: Size): void
  /** Device px on the canvas of a part of the glass, given in shares of its size. */
  part(x: number, y: number, width: number, height: number): Rect
  draw(time: number, grid: CellGrid, change?: Partial<RenderInput>): void
  /** Lets the picture of the last frame burn in for so long. */
  age(seconds: number): void
  /** Red, green, blue and alpha of the last frame, 0..255. Must be called in the task that drew it. */
  pixels(part: Rect): ImageData
  dispose(): void
}

export interface TubeLabOptions {
  readonly still: boolean
  readonly reducedMotion?: boolean
  /** Of the window, CSS px. */
  readonly size?: Size
}

export async function createTubeLab(settings: Settings, { still, reducedMotion = false, size = MONITOR }: TubeLabOptions): Promise<TubeLab> {
  const canvas = document.createElement('canvas')
  let view = nextView(null, size, DPR, settings.fontSize)
  const renderer = await createRenderer(canvas, view, { still })
  const copy = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  if (copy === null) throw new Error('No 2D context to read the monitor with')

  return {
    canvas,
    get metrics() {
      return view.metrics
    },
    resize(window) {
      view = nextView(view, window, DPR, settings.fontSize)
      renderer.setView(view)
    },
    part(x, y, width, height) {
      const { screen } = view.layout
      return {
        x: Math.round((screen.x + x * screen.width) * DPR),
        y: Math.round((screen.y + y * screen.height) * DPR),
        width: Math.round(width * screen.width * DPR),
        height: Math.round(height * screen.height * DPR),
      }
    },
    draw(time, grid, change = {}) {
      renderer.draw({
        ...PLAIN_SCENE,
        time,
        grid,
        cursor: { col: 0, row: 0, visible: false, style: 'block', blink: false, focused: true, movedAt: 0 },
        settings,
        signal: STEADY_SIGNAL,
        leds: { power: 1, activity: 0, fault: 0, call: 0 },
        controls: UNTOUCHED,
        reducedMotion,
        ...change,
      })
    },
    age(seconds) {
      renderer.ageBurnIn(seconds)
    },
    pixels(part) {
      copy.canvas.width = part.width
      copy.canvas.height = part.height
      copy.drawImage(canvas, part.x, part.y, part.width, part.height, 0, 0, part.width, part.height)
      return copy.getImageData(0, 0, part.width, part.height)
    },
    dispose() {
      renderer.dispose()
    },
  }
}

import type { Settings } from '@shared/settings'
import type { ScreenImage } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { createComposer, createImageLayer, createImageStore, createLightMeter, type ImageLayer } from '../images'
import { TerminalSession } from '../terminal'
import type { LabContext } from './lab-scene'
import { showMonitor } from './monitor'

const MEMORY = 256 * 1024 * 1024
/** Milliseconds without news from the decoder after which everything is there. */
const QUIET = 250
const STEP = 1 / 30

export interface PrintedPictures {
  /** What the program prints. */
  readonly output: (metrics: GridMetrics) => string
  /** Lines to scroll back afterwards. */
  readonly scroll?: number
  /** Seconds that films run before the look. */
  readonly at?: number
  readonly revealed?: number
}

/** Prints pictures through the real terminal and shows what becomes of them on the complete monitor. */
export async function showPictures(context: LabContext, settings: Settings, { output, scroll = 0, at = 0, revealed = 1 }: PrintedPictures): Promise<void> {
  const clock = { time: 0 }
  const look = { instantly: true, still: false, isMonochrome: settings.phosphor !== 'color' }
  let made: { readonly session: TerminalSession; readonly layer: ImageLayer; readonly metrics: GridMetrics } | null = null
  const ready = new Promise<void>((resolve) => {
    let timer = 0
    const news = (): void => {
      window.clearTimeout(timer)
      timer = window.setTimeout(resolve, QUIET)
    }
    // The first drawing only tells how many cells there are.
    void showMonitor(context, settings, ({ metrics }) => {
      const session = new TerminalSession({ cols: metrics.cols, rows: metrics.rows, now: () => clock.time, mayFlash: () => false })
      const layer = createImageLayer({
        store: createImageStore({ maxBytes: MEMORY }), engine: session.engine,
        cell: () => ({ width: metrics.cellWidth, height: metrics.cellHeight, dpr: context.dpr }), now: () => clock.time, reply: () => undefined, onChange: news,
        compose: createComposer(), rest: () => Promise.resolve(), measure: createLightMeter(), mayChange: () => true,
        files: { reads: (medium) => medium === 'd', refusal: ({ medium }) => (medium === 'd' ? null : 'EINVAL:unsupported medium'), read: () => Promise.reject(new Error('The lab has no files')) },
      })
      made = { session, layer, metrics }
      layer.receive(output(metrics), (text) => { session.write(text, () => { session.scrollLines(-scroll) }) })
      return { grid: session.grid }
    }).then(news)
  })
  await ready
  await showMonitor(context, settings, () => {
    if (made === null) throw new Error('The terminal is missing')
    const { session, layer, metrics } = made
    session.sync()
    let images: readonly ScreenImage[] = layer.visible(0, metrics, look)
    while (clock.time < at) {
      clock.time += STEP
      images = layer.visible(clock.time, metrics, look)
    }
    return { grid: session.grid, images: images.map((image) => ({ ...image, revealed })) }
  })
}

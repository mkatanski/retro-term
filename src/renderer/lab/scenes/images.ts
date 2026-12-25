import type { ScreenImage } from '../../contracts/pictures'
import { createImageLayer, createImageStore } from '../../images'
import { encodePicture, PICTURE_PROTOCOLS } from '../../images/picture-encoders'
import { drawTestPicture, TEST_PICTURES } from '../../images/test-pictures'
import { TerminalSession } from '../../terminal'
import type { LabScene } from '../lab-scene'
import { settingsFromParams, showMonitor } from '../monitor'

const MEMORY = 256 * 1024 * 1024
/** Output of real programs, for a look at it: images?file=chafa shows .lab/chafa.ans. */
const recordings = import.meta.glob<string>('../../../../.lab/*.ans', { query: '?raw', import: 'default' })

/**
 * A picture between two commands, printed through the real terminal. Options besides those of settingsFromParams:
 * picture=planet|landscape|chart, protocol=iterm|kitty|sixel, size=900x600 in device px, cells=40 (width),
 * revealed=0..1 (the slow scan), scroll=8 (lines to scroll back), offset=10 (first column).
 */
const scene: LabScene = {
  async render(context) {
    const { params, dpr } = context
    const number = (name: string, fallback: number): number => Number(params.get(name) ?? fallback)
    const name = TEST_PICTURES.find((picture) => picture === params.get('picture')) ?? 'planet'
    const protocol = PICTURE_PROTOCOLS.find((known) => known === params.get('protocol')) ?? 'iterm'
    const [width = 900, height = 600] = (params.get('size') ?? '').split('x').map(Number).filter((side) => side > 0)
    const recording = recordings[`../../../../.lab/${params.get('file') ?? ''}.ans`]
    const data = await (recording?.() ?? encodePicture(protocol, drawTestPicture(name, { width, height }), number('cells', 0)))
    const settings = settingsFromParams(params)

    let decoded = (): void => undefined
    const ready = new Promise<void>((resolve) => { decoded = resolve })
    const pictures: { shown: readonly ScreenImage[] } = { shown: [] }
    let session: TerminalSession | null = null
    // The first drawing only tells how many cells there are.
    await showMonitor(context, settings, ({ metrics }) => {
      session = new TerminalSession({ cols: metrics.cols, rows: metrics.rows, now: () => 0, mayFlash: () => false })
      const layer = createImageLayer({
        store: createImageStore({ maxBytes: MEMORY }), engine: session.engine,
        cell: () => ({ width: metrics.cellWidth, height: metrics.cellHeight, dpr }), now: () => 0, reply: () => undefined,
        onChange: () => {
          pictures.shown = layer.visible(0, metrics, true)
          if (pictures.shown.length > 0) decoded()
        },
      })
      const output = `~ $ imgcat ${name}.png\r\n${' '.repeat(number('offset', 0))}${data}\r\n~ $ `
      session.write(layer.receive(output), () => { session?.scrollLines(-number('scroll', 0)) })
      return { grid: session.grid }
    })
    await ready
    await showMonitor(context, settings, () => {
      if (session === null) throw new Error('The terminal is missing')
      session.sync()
      const revealed = number('revealed', 1)
      return { grid: session.grid, images: pictures.shown.map((image) => ({ ...image, revealed })) }
    })
  },
}

export default scene

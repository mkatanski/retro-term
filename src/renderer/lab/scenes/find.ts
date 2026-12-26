import { nextView } from '../../app/view'
import type { ScreenImage } from '../../contracts/pictures'
import { Stand } from '../../copy'
import { createFindOverlay, Hunt } from '../../find'
import { drawTestPicture } from '../../images/test-pictures'
import { TerminalSession } from '../../terminal'
import type { LabScene } from '../lab-scene'
import { settingsFromParams, showMonitor } from '../monitor'

const LISTING = [
  '~/work $ ls -l src', 'total 48', '-rw-r--r--  1 user  staff  1204 Mar  3 10:12 Error.ts', '-rw-r--r--  1 user  staff  8411 Mar  3 10:14 errors.ts',
  '\x1b[34mdrwxr-xr-x\x1b[m  9 user  staff   288 Mar  2 22:01 \x1b[1;34merror-pages\x1b[m', '~/work $ make test', '\x1b[32mok\x1b[m    parses a line', '\x1b[31merror\x1b[m two things are wrong',
  '\x1b[41;37m ERROR \x1b[m expected 3, got 4', '  \x1b[2mat errors.ts:12\x1b[m', '\x1b[7m error \x1b[m in inverse, \x1b[33mzażółć errors 漢字\x1b[m', '~/work $ echo "no error"', 'no error', '~/work $ ',
].join('\r\n')

/**
 * The find line over a terminal, FIND-01, and copy mode, SEL-01. Options besides those of settingsFromParams: text=error,
 * steps=1 (times Up was pressed), copy=1 (Return was pressed), picture=1 (an image that reaches under the line).
 */
const scene: LabScene = {
  async render(context) {
    const { params, width, height, dpr } = context
    const settings = settingsFromParams(params)
    const text = params.get('text') ?? 'error'
    const { metrics } = nextView(null, { width, height }, dpr, settings.fontSize)
    const { cols, rows, cellWidth, cellHeight, originX, originY } = metrics
    const session = new TerminalSession({ cols, rows, now: () => 0, mayFlash: () => false })
    await new Promise<void>((resolve) => { session.write(LISTING.repeat(3), resolve) })

    const stand = new Stand(session, 1)
    const hunt = new Hunt(stand)
    hunt.look(text, true)
    hunt.advance(() => 0)
    for (let step = 0; step < Number(params.get('steps') ?? 1); step += 1) hunt.go(-1)
    const { current } = hunt
    const isCopying = params.get('copy') === '1' && current !== null
    if (isCopying) session.selection.range(current)
    session.sync()

    const images: ScreenImage[] = params.get('picture') !== '1' ? [] : [{
      id: 1, source: await createImageBitmap(drawTestPicture('planet', { width: 600, height: 400 })),
      x: originX + 20 * cellWidth, y: originY + (rows - 6) * cellHeight, width: 30 * cellWidth, height: 9 * cellHeight, revealed: 1,
    }]
    const { tally } = hunt
    const { grid, cursor, images: shown } = createFindOverlay().draw({ grid: session.grid, cursor: session.cursor, images, metrics, next: Infinity, pending: false }, {
      stand, hunt,
      line: isCopying ? { kind: 'copy', cursor: { line: current.startLine, col: current.startCol, isAhead: false }, isFocused: true }
        : { kind: 'field', field: { text, from: text.length, to: text.length, composed: null }, isFocused: true },
      count: tally === null ? '' : `${tally.number}/${tally.count}`,
    }, 0)
    await showMonitor(context, settings, () => ({ grid, cursor, images: shown }))
  },
}

export default scene

import { nextView } from '../../app/view'
import type { ScreenImage } from '../../contracts/pictures'
import { drawTestPicture } from '../../images/test-pictures'
import { createCatalogue, createPaletteOverlay, rank, viewOf, type ListedChannel } from '../../palette'
import { TerminalSession } from '../../terminal'
import { formFromParams } from '../form'
import type { LabScene } from '../lab-scene'
import { settingsFromParams, showMonitor } from '../monitor'

const LISTING = [
  '~/work $ git status', 'On branch main', 'Changes not staged for commit:', '\x1b[31m  modified:   src/renderer/chassis/layout.ts', '  modified:   src/renderer/gpu/crt-geometry.wgsl\x1b[m',
  '~/work $ make test', '\x1b[32mok\x1b[m    parses a line', '\x1b[32mok\x1b[m    zażółć gęślą jaźń 漢字', '\x1b[31merror\x1b[m two things are wrong', '\x1b[41;37m ERROR \x1b[m expected 3, got 4',
  '~/work $ ls -l src', 'total 48', '-rw-r--r--  1 user  staff  1204 Mar  3 10:12 Error.ts', '\x1b[34mdrwxr-xr-x\x1b[m  9 user  staff   288 Mar  2 22:01 \x1b[1;34merror-pages\x1b[m', '~/work $ ',
].join('\r\n')
const CHANNELS: readonly ListedChannel[] = [
  { number: 1, title: 'zsh', shell: 'zsh', folder: '/Users/user/work' },
  { number: 2, title: 'vim notes.md', shell: 'zsh', folder: '/Users/user/work/a/longer/path/to/the/notes' },
  { number: 4, title: 'make test', shell: 'bash', folder: null },
]
const IDLE: readonly string[] = ['channel:1', 'command:copy', 'command:channel-calling', 'command:phosphor-amber', 'command:palette']

/**
 * The command palette over a terminal, PAL-01. Options besides those of settingsFromParams and formFromParams: text=nc,
 * down=2 (times Down was pressed), picture=1 (an image that reaches under the list).
 */
const scene: LabScene = {
  async render(context) {
    const { params, width, height, dpr } = context
    const settings = settingsFromParams(params)
    const { metrics } = nextView(null, { width, height }, dpr, settings.fontSize, formFromParams(params))
    const { cols, rows, cellWidth, cellHeight, originX, originY } = metrics
    const session = new TerminalSession({ cols, rows, now: () => 0, mayFlash: () => false })
    await new Promise<void>((resolve) => { session.write(Array.from({ length: 3 }, () => LISTING).join('\r\n'), resolve) })
    session.sync()

    const text = params.get('text') ?? ''
    const all = createCatalogue()(settings, CHANNELS)
    const entries = rank(all, text) ?? all
    const images: ScreenImage[] = params.get('picture') !== '1' ? [] : [{
      id: 1, source: await createImageBitmap(drawTestPicture('planet', { width: 600, height: 400 })),
      x: originX + 4 * cellWidth, y: originY + 4 * cellHeight, width: 30 * cellWidth, height: 9 * cellHeight, revealed: 1,
    }]
    const { grid, cursor, plates } = createPaletteOverlay().draw({ grid: session.grid, cursor: session.cursor, plates: [], metrics }, {
      entries, field: { text, from: text.length, to: text.length, composed: null }, isFocused: true, isIdle: ({ id }) => IDLE.includes(id),
      ...viewOf({ first: 0, marked: Number(params.get('down') ?? 1) }, entries.length, 13),
    }, 0)
    await showMonitor(context, settings, () => ({ grid, cursor, plates, images }))
  },
}

export default scene

import type { PanelLayout } from '../layout'
import { ARROWS, fitHints, HINT_GAP, hintName, hintsOf, hintWidth, type Hint } from '../model/hints'
import { channelNotice } from '../model/status'
import { WIDE_COLS } from '../panel-font-size'
import { shorten, wrap, type Surface } from './surface'
import type { PanelView } from './view'

/** Where sentences and hints begin: under the labels. */
const TEXT_COL = 2

function drawHint(s: Surface, col: number, row: number, hint: Hint): void {
  const { id, key, does } = hint
  const width = hintWidth(hint)
  if (key === ARROWS) {
    s.arrow(col, row, 'left')
    s.arrow(col + 2, row, 'right')
  } else s.text(col, row, key)
  s.text(col + key.length + 1, row, does, { dim: true })
  if (id === null) return
  if (key !== ARROWS) {
    s.area(col - 1, row, width + 2, 1, { kind: 'hint', hint: id, name: hintName(hint) })
    return
  }
  s.area(col - 1, row, 2, 1, { kind: 'hint', hint: 'left', name: hintName(hint, 'left') })
  s.area(col + 1, row, width, 1, { kind: 'hint', hint: 'right', name: hintName(hint, 'right') })
}

/** The rule, the help of the focused row and the keys that work now. */
export function drawFooter(s: Surface, { rule, help, hints: hintRow }: PanelLayout, view: PanelView): void {
  const { cols } = s.metrics
  const y = s.y(rule + 0.6)
  s.strokes.line(s.x(0), y, s.x(cols), y, { width: 1.5, light: 0.45 })
  const hints = hintsOf(view.state)
  let room = cols - TEXT_COL

  if (cols >= WIDE_COLS) {
    const { text, calls } = channelNotice(view.machine)
    const col = cols - 1 - text.length
    if (calls) {
      s.plate(col, help, text)
      s.area(col - 1, help, text.length + 2, 1, { kind: 'call' })
    } else s.text(col, help, text, { dim: true })
    room = col - 2 - TEXT_COL
  }
  const [first = '', ...rest] = wrap(view.status, room)
  s.text(TEXT_COL, help, first)
  s.area(TEXT_COL, help, room, 1, { kind: 'status' })
  if (rest.length > 0) {
    // What the screen says about a long shortcut can need both lines of a small one. The keys come back after it.
    s.text(TEXT_COL, hintRow, shorten(rest.join(' '), cols - TEXT_COL))
    return
  }
  let col = TEXT_COL
  for (const hint of fitHints(hints, cols - TEXT_COL - 1)) {
    drawHint(s, col, hintRow, hint)
    col += hintWidth(hint) + HINT_GAP
  }
}

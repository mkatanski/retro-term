import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import type { TerminalSession } from './terminal-session'

export interface Mirror {
  /** Costs a DOM update per changed row, so the caller decides how often. */
  update(session: Pick<TerminalSession, 'grid'>): void
}

function rowText({ chars, cols, flags }: CellGrid, row: number): string {
  let text = ''
  for (let index = row * cols; index < (row + 1) * cols; index += 1) {
    if (((flags[index] ?? 0) & CellFlag.WideTail) !== 0) continue
    const char = chars[index] ?? ''
    text += char === '' ? ' ' : char
  }
  return text.trimEnd()
}

/** Keeps a plain-text copy of the screen in the DOM for assistive technology and tests: one div per row. */
export function createMirror(element: HTMLElement): Mirror {
  let shown: CellGrid | null = null
  let shownRevision = 0
  let rows: { readonly element: HTMLElement; text: string }[] = []

  const rebuild = (count: number): void => {
    rows = Array.from({ length: count }, () => ({ element: element.ownerDocument.createElement('div'), text: '' }))
    element.replaceChildren(...rows.map((row) => row.element))
  }

  return {
    update({ grid }) {
      if (grid === shown && grid.revision === shownRevision) return
      if (grid.rows !== rows.length) rebuild(grid.rows)
      rows.forEach((row, index) => {
        const text = rowText(grid, index)
        if (text === row.text) return
        row.text = text
        row.element.textContent = text
      })
      shown = grid
      shownRevision = grid.revision
    },
  }
}

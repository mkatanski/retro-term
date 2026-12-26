import { CellFlag, underlineStyleOf, type CellGrid } from '../contracts/cell-grid'
import type { UnderlinedText } from '../contracts/test-api'

/** The stretches of text with a line below them, for e2e runs. */
export function underlinedText({ cols, chars, flags, underlineColor }: Pick<CellGrid, 'cols' | 'chars' | 'flags' | 'underlineColor'>): readonly UnderlinedText[] {
  const found: UnderlinedText[] = []
  chars.forEach((char, cell) => {
    const cellFlags = flags[cell] ?? 0
    const style = underlineStyleOf(cellFlags)
    if (style === null) return
    const [row, col] = [Math.floor(cell / cols), cell % cols]
    const color = (cellFlags & CellFlag.UnderlineColored) === 0 ? null : underlineColor[cell] ?? 0
    const isTail = (cellFlags & CellFlag.WideTail) !== 0
    const last = found.at(-1)
    const text = isTail ? '' : char === '' ? ' ' : char
    const isNext = last?.row === row && last.style === style && last.color === color && underlineStyleOf(flags[cell - 1] ?? 0) !== null
    if (isNext) found[found.length - 1] = { ...last, text: last.text + text }
    else found.push({ row, col, text, style, color })
  })
  return found
}

import { MARK } from '@shared/api'
import type { IBuffer, IBufferCell } from '@xterm/headless'
import type { CellPosition } from './cell-position'

/**
 * Where the marks of programs stand on a screen (REMOTE-42), by their text. Null for one that is there more than once:
 * nobody can tell which of them counts.
 */
export type ScreenMarks = ReadonlyMap<string, CellPosition | null>

const NONE: ScreenMarks = new Map()

/** Collects the marks of one screen while somebody goes through its cells. */
export class MarkNotes {
  private found: Map<string, CellPosition | null> | null = null

  look(cell: IBufferCell, col: number, row: number): void {
    if (cell.getCode() <= 0x7f) return
    const chars = cell.getChars()
    if (!chars.startsWith(MARK)) return
    this.found ??= new Map()
    this.found.set(chars, this.found.has(chars) ? null : { col, row })
  }

  get all(): ScreenMarks {
    return this.found ?? NONE
  }
}

/** The marks on the live screen, which is not the one that is shown when the user has scrolled up. */
export function readMarks({ active }: { readonly active: IBuffer }, size: { readonly cols: number; readonly rows: number }): ScreenMarks {
  return marksFrom(active, active.baseY, size)
}

function marksFrom(active: IBuffer, top: number, { cols, rows }: { readonly cols: number; readonly rows: number }): ScreenMarks {
  const notes = new MarkNotes()
  const cell = active.getNullCell()
  for (let row = 0; row < rows; row += 1) {
    const line = active.getLine(top + row)
    for (let col = 0; col < cols; col += 1) {
      const loaded = line?.getCell(col, cell)
      if (loaded !== undefined) notes.look(loaded, col, row)
    }
  }
  return notes.all
}

/** For so long at most a picture waits for a mark, in seconds: a frame at 60 Hz. Displays do not keep to their beat exactly, and a second frame would be too much. */
const LONGEST_WAIT = 1 / 60 - 0.002

/**
 * A program that draws its whole page anew writes over its marks and puts them back behind the text. A picture from in between
 * would be without its light for a frame. So while there are fewer marks than in the last picture that one stays, for a beat
 * at most: text and light together, so the light never lies over anything but what it was put there for.
 */
export class MarkWait {
  private endsAt = Number.POSITIVE_INFINITY
  private isOff = false

  /** When there will be a picture, whatever has come by then; Infinity while nobody waits. */
  get until(): number {
    return this.endsAt
  }

  /** `shown`: the marks of the last picture; `view`: the cells that the next one would show. Call before each picture. */
  look(shown: ScreenMarks, view: MarkView, time: number): boolean {
    if (this.isOff || !isAnyMissing(shown, view)) this.endsAt = Number.POSITIVE_INFINITY
    else if (this.endsAt === Number.POSITIVE_INFINITY) this.endsAt = time + LONGEST_WAIT
    return this.endsAt !== Number.POSITIVE_INFINITY && time < this.endsAt
  }

  /** The last picture is not on the screen any more, so the next one waits for nothing. */
  skip(): void {
    this.isOff = true
  }

  /** There is a new picture, whatever it shows. */
  end(): void {
    this.endsAt = Number.POSITIVE_INFINITY
    this.isOff = false
  }
}

export interface MarkView {
  readonly buffer: { readonly active: IBuffer }
  readonly cols: number
  readonly rows: number
}

/** Mostly all of them are where they were, and then nobody has to go through all the cells. */
function isAnyMissing(shown: ScreenMarks, { buffer, cols, rows }: MarkView): boolean {
  if (shown.size === 0) return false
  const { active } = buffer
  const isThere = [...shown].every(([mark, at]) => at !== null && active.getLine(active.viewportY + at.row)?.getCell(at.col)?.getChars() === mark)
  return !isThere && marksFrom(active, active.viewportY, { cols, rows }).size < shown.size
}

import type { Mirror, TerminalSession } from '../terminal'
import type { CellGrid } from '../contracts/cell-grid'

/** The DOM copy of the screen follows at most this often. */
const INTERVAL = 0.05

type Source = Pick<TerminalSession, 'grid'>

export interface MirrorFeed {
  /** Returns when it wants to be called again; Infinity when the mirror is up to date. */
  update(source: Source, t: number): number
  flush(source: Source): void
}

export function createMirrorFeed(mirror: Mirror): MirrorFeed {
  let copied: { readonly grid: CellGrid; readonly revision: number } | null = null
  let copiedAt = Number.NEGATIVE_INFINITY

  const flush = (source: Source): void => {
    mirror.update(source)
    copied = { grid: source.grid, revision: source.grid.revision }
  }

  return {
    update(source, t) {
      if (copied?.grid === source.grid && copied.revision === source.grid.revision) return Number.POSITIVE_INFINITY
      if (t - copiedAt < INTERVAL) return copiedAt + INTERVAL
      flush(source)
      copiedAt = t
      return Number.POSITIVE_INFINITY
    },
    flush,
  }
}

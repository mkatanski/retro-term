/** When a larger part of the screen changes in one frame, nothing flashes (CRT-05). */
const MASS_CHANGE = 0.25
/** Fresh text on less of the screen than this, all taken together, does not count as a flash of the picture. */
const SMALL_CHANGE = 0.03
/** Seconds in which output that arrives in pieces belongs to one flash. */
const BURST = 0.1
/** A cell that flashed rests this long, which leaves less than three flashes a second. */
export const CELL_REST = 0.35

/**
 * Decides whether freshly written text may flash. Programs that redraw part of the screen several times a second
 * would make it strobe otherwise (NFR-08).
 */
export class FlashBudget {
  private readonly mayFlash: (time: number) => boolean
  private small: readonly { readonly time: number; readonly cells: number }[] = []
  private burstUntil = Number.NEGATIVE_INFINITY

  /** `mayFlash` is asked once for each larger flash and shares its budget with everything else that flashes. */
  constructor(mayFlash: (time: number) => boolean) {
    this.mayFlash = mayFlash
  }

  allows(time: number, freshCells: number, allCells: number): boolean {
    if (freshCells === 0 || freshCells > allCells * MASS_CHANGE) return false
    this.small = this.small.filter((change) => time - change.time < CELL_REST)
    const lit = this.small.reduce((sum, change) => sum + change.cells, 0)
    if (lit + freshCells <= allCells * SMALL_CHANGE) {
      this.small = [...this.small, { time, cells: freshCells }]
      return true
    }
    if (time < this.burstUntil) return true
    if (!this.mayFlash(time)) return false
    this.burstUntil = time + BURST
    return true
  }
}

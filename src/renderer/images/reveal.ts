const SHORTEST = 1.2
const LONGEST = 2.5
/** Rows on the screen up to which a picture takes the shortest time, and from which on it takes the longest. */
const SMALL = 8
const LARGE = 30

export function revealSeconds(rows: number): number {
  const share = Math.min(1, Math.max(0, (rows - SMALL) / (LARGE - SMALL)))
  return SHORTEST + (LONGEST - SHORTEST) * share
}

/** The slow scan: the beam writes a picture once, from the top (IMG-04). */
export class Reveal {
  private startedAt: number | null = null
  private endsAt = Infinity
  private first = 0

  /**
   * Share of the picture drawn at `t`. The first call starts the beam: `rows` of the picture are in view then and
   * the share `hidden` of it lies above the screen, where nobody would see it being drawn.
   */
  at(t: number, rows: number, hidden: number): number {
    if (this.startedAt === null) {
      this.startedAt = t
      this.endsAt = Math.min(this.endsAt, t + revealSeconds(rows))
      this.first = Math.min(1, Math.max(0, hidden))
    }
    if (t >= this.endsAt) return 1
    return this.first + (1 - this.first) * Math.max(0, (t - this.startedAt) / (this.endsAt - this.startedAt))
  }

  finish(): void {
    this.endsAt = -Infinity
  }

  /** The whole picture has been written. */
  isOver(t: number): boolean {
    return t >= this.endsAt
  }

  isRunning(t: number): boolean {
    return this.startedAt !== null && t < this.endsAt
  }
}

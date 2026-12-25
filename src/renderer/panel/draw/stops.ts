export interface Stop {
  readonly col: number
  readonly cols: number
}

/** Blanks between two names on a scale, at least. */
export const STOP_GAP = 2

/**
 * The one rule for names on a scale: the same whole number of blanks between all of them, and what is left of the
 * room stays free at the end.
 */
export function placeStops(names: readonly string[], col: number, gap: number = STOP_GAP): Stop[] {
  let at = col
  return names.map((name) => {
    const stop = { col: at, cols: name.length }
    at += name.length + gap
    return stop
  })
}

/** Names that span `cols` columns from `col` on, with the odd blanks at both ends; null when not even two blanks fit between them. */
export function spreadStops(names: readonly string[], col: number, cols: number): Stop[] | null {
  const letters = names.reduce((sum, name) => sum + name.length, 0)
  const gaps = Math.max(1, names.length - 1)
  const gap = Math.floor((cols - letters) / gaps)
  return gap < STOP_GAP ? null : placeStops(names, col + Math.floor((cols - letters - gap * gaps) / 2), gap)
}

export const stopsEnd = (stops: readonly Stop[]): number => {
  const last = stops.at(-1)
  return last === undefined ? 0 : last.col + last.cols
}

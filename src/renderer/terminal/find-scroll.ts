/**
 * How many rows the text moved up between two frames (negative: down), judged by row hashes.
 * Looks at content rather than at buffer positions, so it also sees scrolling inside a region of vim or tmux.
 */
export function findScroll(before: Int32Array, after: Int32Array, blank: number): number {
  const rows = after.length
  let best = 0
  let bestScore = 0
  for (let distance = 1; distance < rows; distance += 1) {
    for (const shift of [distance, -distance]) {
      let score = 0
      for (let row = Math.max(0, -shift); row < Math.min(rows, rows - shift); row += 1) {
        const hash = after[row]
        // The text must be new here and gone from where it was, or it is only a repeated line.
        if (hash !== blank && hash === before[row + shift] && hash !== before[row] && hash !== after[row + shift]) score += 1
      }
      if (score > bestScore) {
        best = shift
        bestScore = score
      }
    }
  }
  return best
}

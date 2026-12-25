import type { Figure, FigureInput, Plot } from './plot'

const JOBS = [['LS', 0.4], ['GIT PUSH', 4], ['TESTS', 24], ['BUILD', 140]] as const
const MARKS = [['1S', 1], ['10S', 10], ['1M', 60], ['10M', 600]] as const
const [SHORTEST, LONGEST] = [0.2, 600]
const NAME_COLS = 9

function draw(plot: Plot, limit: number): void {
  const { s, cells, compact } = plot
  const names = compact ? 0 : NAME_COLS
  const step = cells.rows >= 12 ? 2 : 1
  const first = cells.row + Math.max(1, Math.floor((cells.rows - 2 - JOBS.length * step) / 2))
  const axis = Math.min(cells.row + cells.rows - 2, first + JOBS.length * step + 1)
  const from = s.x(cells.col + 2 + names)
  const width = s.x(cells.col + cells.cols - 2) - from
  const at = (seconds: number): number => from + (width * Math.log(seconds / SHORTEST)) / Math.log(LONGEST / SHORTEST)
  const base = s.y(axis) - s.ch * 0.15
  s.strokes.line(from, base, from + width, base, { width: 1.5, light: 0.8 })
  for (const seconds of [0.2, 0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600]) {
    s.strokes.line(at(seconds), base, at(seconds), base - s.ch * 0.3, { width: 1.5, light: 0.8 })
  }
  if (!compact) {
    const last = cells.col + cells.cols - 1
    for (const [name, seconds] of MARKS) plot.label(Math.min(last - name.length, plot.colAt(at(seconds), name.length)), axis, name, { dim: true })
  }
  JOBS.forEach(([name, seconds], index) => {
    const row = first + index * step
    const calls = limit > 0 && seconds > limit
    const y = s.y(row + 0.5)
    if (!compact) plot.label(cells.col + 1, row, name, { dim: !calls })
    s.strokes.line(from, y, at(seconds), y, { width: s.heavy(0.22), light: calls ? 1 : 0.45 })
    if (!calls) return
    s.strokes.dot(at(seconds), y, { width: s.heavy(0.4), light: 2 })
    // Rings to the right of its end: it calls.
    for (const ring of [1, 1.7, 2.4]) s.strokes.arc(at(seconds), y, s.ch * 0.4 * ring, Math.PI * 0.25, Math.PI * 0.75, { width: 2, light: 1.6 / ring })
  })
  if (limit > 0) s.strokes.line(at(limit), s.y(first) - s.ch * 0.3, at(limit), base, { width: 2.5, light: 1.8 })
}

const limitText = (seconds: number): string => (seconds < 60 ? `${seconds} S` : `${seconds / 60} MIN`)

/** A few commands on a logarithmic time axis; those that run past the limit call. */
export function timeline({ settings }: FigureInput): Figure {
  const limit = settings.callAfter
  return { title: 'WHO CALLS', reading: limit === 0 ? 'NOBODY CALLS' : `CALLS AFTER ${limitText(limit)}`, draw: (plot) => { draw(plot, limit) } }
}

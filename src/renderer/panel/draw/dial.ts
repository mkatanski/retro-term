import { PAGE_IDS, PAGE_SHORT, PAGE_STAMPS, PAGE_STATIONS, type PageId } from '../catalog/rows'
import { changedOnPage, pageIsWrong } from '../model/status'
import { placeStops, spreadStops, stopsEnd, type Stop } from './stops'
import type { Surface } from './surface'
import type { PanelView } from './view'

const SCALE = 1.12
/** Seconds the needle takes from page to page. */
export const NEEDLE_SECONDS = 0.1

export interface Dial {
  readonly names: readonly string[]
  readonly stops: readonly Stop[]
}

/**
 * Where the names of the pages stand: numbered where every name has room for its number, in full where they fit, and
 * else as short as on a front panel. All pages are in sight at every size, and none moves when another one opens.
 */
export function dialStops(cols: number): Dial {
  const [plain, short, stamps] = [PAGE_STATIONS, PAGE_SHORT, PAGE_STAMPS].map((names) => PAGE_IDS.map((page) => names[page])) as [string[], string[], string[]]
  // The tenth is on the digit 0, as on every keyboard.
  const numbered = plain.map((name, index) => `${(index + 1) % 10} ${name}`)
  for (const names of [numbered, plain, short, stamps]) {
    const stops = spreadStops(names, 1, cols - 2)
    if (stops !== null) return { names, stops }
    // Short of two columns, the first name starts in the first one: its frame stands in the margin then.
    const tight = placeStops(names, 0)
    if (stopsEnd(tight) <= cols) return { names, stops: tight }
  }
  return { names: stamps, stops: placeStops(stamps, 0) }
}

const middle = (stop: Stop): number => stop.col + stop.cols / 2

function drawScale(s: Surface): void {
  const { cols } = s.metrics
  const y = s.y(SCALE)
  s.strokes.line(s.x(0), y, s.x(cols), y, { width: 1.5, light: 0.7 })
  for (let tick = 0; tick <= cols; tick += 1) {
    const length = tick % 10 === 0 ? 0.34 : tick % 5 === 0 ? 0.24 : 0.13
    s.strokes.line(s.x(tick), y, s.x(tick), y + s.ch * length, { width: 1.25, light: 0.45 })
  }
}

function drawFindLine(s: Surface, { state }: PanelView): void {
  const { find } = state
  if (find === null) return
  s.text(1, 0, '/', { hot: true })
  s.text(3, 0, `${find.text}_`, { hot: true })
  s.area(0, 0, s.metrics.cols, 1, { kind: 'find' })
}

/** The page dial: all pages on one scale over the full width and a needle at the open one. Find takes its names. */
export function drawDial(s: Surface, view: PanelView): void {
  const { state, t, still } = view
  drawScale(s)
  if (state.find !== null) {
    drawFindLine(s, view)
    return
  }
  const { names, stops } = dialStops(s.metrics.cols)
  const focused = state.focus.kind === 'dial'
  const at = (page: PageId): number => middle(stops[PAGE_IDS.indexOf(page)] ?? { col: 0, cols: 0 })
  PAGE_IDS.forEach((page, index) => {
    const [stop, name] = [stops[index], names[index]]
    if (stop === undefined || name === undefined) return
    const open = page === state.page
    if (!open) s.text(stop.col, 0, name, { dim: true })
    else if (focused) s.plate(stop.col, 0, name)
    else {
      s.text(stop.col, 0, name, { hot: true })
      s.box(stop.col - 0.5, 0, stop.cols + 1, 1, { width: 1.5, light: 1.2 })
    }
    if (pageIsWrong(page, state)) {
      s.strokes.line(s.x(stop.col - 1.15), s.y(0.3), s.x(stop.col - 1.15), s.y(0.7), { width: s.exact(s.cw * 0.3), light: 2 })
    } else if (changedOnPage(page, state) > 0) s.strokes.dot(s.x(stop.col - 1.15), s.y(0.5), { width: s.exact(s.cw * 0.42), light: 1.5 })
    s.area(stop.col - 1, 0, stop.cols + 2, 2, { kind: 'tab', page })
  })
  const { motion } = state
  const share = still || motion?.kind !== 'page' ? 1 : Math.min(1, Math.max(0, (t - motion.at) / NEEDLE_SECONDS))
  const from = motion?.kind === 'page' ? at(motion.from) : at(state.page)
  const needle = s.x(from + (at(state.page) - from) * share)
  s.strokes.line(needle, s.y(SCALE) - s.ch * 0.1, needle, s.y(SCALE) + s.ch * 0.5, { width: 4, light: 2 })
}

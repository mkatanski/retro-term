import type { CellGrid } from '../../contracts/cell-grid'
import type { VectorScene } from '../../contracts/pictures'
import type { GridMetrics } from '../../contracts/render'
import { figureFor } from '../figures/choose'
import { focusedRow, panelLayout, type PanelLayout } from '../layout'
import { drawDial } from './dial'
import { drawField, drawWire } from './field'
import { drawFooter } from './footer'
import { drawLines } from './lines'
import { drawOverview } from './overview'
import { motionSeconds, reveal } from './reveal'
import { Surface, type HitArea } from './surface'
import { isDimReadable, type PanelView } from './view'

/** One picture of the settings screen. */
export interface Picture {
  readonly grid: CellGrid
  readonly vectors: VectorScene
  /** What lies where, the later ones on top. */
  readonly areas: readonly HitArea[]
  readonly layout: PanelLayout
  /** The row whose figure the field shows; null for the dial or without a field. */
  readonly figureRow: string | null
}

/** The row the field and the help line follow: the one under the resting pointer, else the focused one. */
export function shownRow({ state }: PanelView): string | null {
  if (state.recorder !== null) return state.recorder.row
  if (state.restore !== null) return 'restore'
  if (state.picker !== null) return state.picker.row
  if (state.hover !== null) return state.hover
  return state.find === null && state.focus.kind === 'dial' ? null : focusedRow(state)?.id ?? null
}

/** Seconds a motion has run, or null when nothing moves. */
export function motionAge({ state, t, still }: PanelView): number | null {
  const { motion } = state
  if (motion === null || still) return null
  const age = t - motion.at
  return age >= 0 && age < motionSeconds(motion.kind) ? age : null
}

/** Draws the screen: a function of the state, what the machine says, and the cells there are. */
export function draw(view: PanelView, metrics: GridMetrics): Picture {
  const state = { ...view.state, size: { cols: metrics.cols, rows: metrics.rows } }
  const sized = { ...view, state }
  const layout = panelLayout(state)
  const s = new Surface(metrics, isDimReadable(state.settings))

  s.layer('dial')
  drawDial(s, sized)
  s.layer('rows')
  const lines = layout.overview === null ? drawLines(s, layout, sized) : null
  if (layout.overview !== null) drawOverview(s, layout.overview, layout, sized)
  drawFooter(s, layout, sized)
  const figureRow = shownRow(sized)
  if (layout.field !== null) {
    if (layout.beside && lines?.focus != null && state.hover === null) {
      drawWire(s, lines.focus.row, Math.max(lines.focus.end, lines.edge), layout.field)
    }
    s.layer('field')
    drawField(s, layout.field, layout.fieldForm, figureFor({ state, settings: state.settings, machine: view.machine, load: view.load, row: figureRow }))
  }
  const age = motionAge(sized)
  const kind = state.motion?.kind
  const vectors = age === null || kind === undefined ? s.strokes : reveal(s, kind, age, layout.field)
  return { grid: s.grid, vectors, areas: s.areas, layout, figureRow: layout.field === null ? null : figureRow }
}

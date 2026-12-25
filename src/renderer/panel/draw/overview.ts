import { COMMAND_IDS, COMMANDS } from '@shared/commands'
import { plusText } from '../catalog/caps'
import { keyRowId, rowOf } from '../catalog/rows'
import { isChanged, shortcutOf } from '../catalog/values'
import { OVERVIEW_COLUMNS, type Area } from '../layout'
import { drawCorners, drawLamp } from './row'
import { shorten, type Surface } from './surface'
import type { PanelView } from './view'

/** Columns between two columns of commands. */
const BETWEEN = 2
/** A lamp for a changed shortcut and the edge of the focused label stand in front of a label. */
const LEAD = 2
/** Blanks between a label and its shortcut, at least. */
const LEAST_LEADER = 2

type Entry = { readonly heading: string } | { readonly row: string } | null

/** The lines of one column: each group under its name, a blank line between groups where there is room. */
function entriesOf(groups: readonly string[], room: number): Entry[] {
  const parts = groups.map((group): Entry[] => [
    { heading: group }, ...COMMAND_IDS.filter((id) => COMMANDS[id].group === group).map((id): Entry => ({ row: keyRowId(id) })),
  ])
  const tight = parts.flat()
  return tight.length + parts.length - 1 <= room ? parts.flatMap((part, index) => (index === 0 ? part : [null, ...part])) : tight
}

interface Column {
  readonly col: number
  readonly cols: number
}

/**
 * Every column gets what its longest label needs in front of its factory shortcut, and a third of what is left.
 * At 104 columns that is just enough to cut none; a longer shortcut of the user's shortens its label.
 */
export function overviewWidths(cols: number): Column[] {
  const needs = OVERVIEW_COLUMNS.map((groups) => Math.max(...COMMAND_IDS.map((id) => COMMANDS[id])
    .filter(({ group }) => groups.includes(group))
    .map(({ label, shortcut }) => LEAD + label.length + LEAST_LEADER + plusText(shortcut).length)))
  const spare = cols - BETWEEN * (needs.length - 1) - needs.reduce((sum, need) => sum + need, 0)
  let col = 0
  return needs.map((need, index) => {
    const column = { col, cols: need + Math.floor((spare + index) / needs.length) }
    col += column.cols + BETWEEN
    return column
  })
}

/** All commands at once, in three columns over the full width. */
export function drawOverview(s: Surface, area: Area, view: PanelView): void {
  const { state } = view
  const columns = overviewWidths(area.cols)
  const focus = state.focus.kind === 'row' ? state.focus.id : null
  OVERVIEW_COLUMNS.forEach((groups, column) => {
    const { col, cols: width } = columns[column] ?? { col: 0, cols: 0 }
    entriesOf(groups, area.rows).slice(0, area.rows).forEach((entry, index) => {
      const at = area.row + index
      if (entry === null) return
      if ('heading' in entry) {
        s.text(col + LEAD, at, entry.heading, { dim: true })
        const y = s.y(at + 0.55)
        s.strokes.line(s.x(col + LEAD + entry.heading.length + 1), y, s.x(col + width), y, { width: 1.25, light: 0.35 })
        return
      }
      const row = rowOf(entry.row)
      if (row?.kind !== 'shortcut') return
      const shortcut = shortcutOf(row.command, state.settings)
      const keys = plusText(shortcut)
      const focused = focus === row.id
      const label = shorten(row.label, width - LEAD - LEAST_LEADER - keys.length)
      s.area(col, at, width, 1, { kind: 'row', row: row.id, part: 'body' })
      if (isChanged(row, state.settings)) drawLamp(s, col, at)
      if (focused) s.slab(col + 1, at, ` ${label} `)
      else s.text(col + LEAD, at, label)
      if (state.hover === row.id && !focused) drawCorners(s, col + 1, at, label.length + 2)
      const from = col + LEAD + label.length + 1
      const to = col + width - keys.length - 1
      // Leader dots lead the eye across; they keep a blank on either side.
      for (let dot = from + 1; dot < to; dot += 1) s.strokes.dot(s.x(dot + 0.5), s.y(at + 0.72), { width: 1.6, light: 0.45 })
      s.text(col + width - keys.length, at, keys, { dim: shortcut === null && !focused, hot: focused })
      s.area(col + 1, at, label.length + 2, 1, { kind: 'row', row: row.id, part: 'label' })
      s.area(col + width - keys.length - 1, at, keys.length + 1, 1, { kind: 'row', row: row.id, part: 'caps' })
    })
  })
}

import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { CellFlag, type CellGrid } from '../../contracts/cell-grid'
import type { GridMetrics } from '../../contracts/render'
import { Player } from '../model/testing'
import { statusOf } from '../model/status'
import type { PanelView } from './view'

export const FACTS = {
  version: '0.2.0', electron: '45.8.2', chrome: '156.0.7613.42', gpu: 'Apple M3 Pro', shell: '/bin/zsh', openChannels: 3, runningChannels: 3,
  calling: [] as readonly number[], startedAt: 0, terminal: { cols: 83, rows: 16 }, notice: '',
}

/** A grid of 10 x 26.5 px cells, as on the reference window. */
export const metricsOf = (cols: number, rows: number): GridMetrics => ({ cols, rows, cellWidth: 10, cellHeight: 26.5, originX: 36.5, originY: 42 })

export function viewOf(player: Player, rest: Partial<PanelView> = {}): PanelView {
  const machine = rest.machine ?? { facts: FACTS, dropDown: player.state.dropDown, uptime: 4 * 60 + 17 }
  return { state: player.state, machine, status: statusOf(player.state, machine, player.t), load: [0.2, 0.25, 0.23], t: player.t, still: true, ...rest }
}

export const playerAt = (cols: number, rows: number, settings: Partial<Settings> = {}): Player => new Player({ ...DEFAULT_SETTINGS, ...settings }, { cols, rows })

/** The cells as text: lit cells in brackets of `[` `]` are told apart by a line of `^` under them when asked. */
export function textOf(grid: CellGrid, marks = false): string[] {
  const lines: string[] = []
  for (let row = 0; row < grid.rows; row += 1) {
    let [text, lit] = ['', '']
    for (let col = 0; col < grid.cols; col += 1) {
      const cell = row * grid.cols + col
      const char = grid.chars[cell] ?? ''
      text += char === '' ? ' ' : char
      lit += ((grid.flags[cell] ?? 0) & CellFlag.Inverse) !== 0 ? '^' : ' '
    }
    lines.push(text.trimEnd())
    if (marks && lit.trim() !== '') lines.push(lit.trimEnd())
  }
  return lines
}

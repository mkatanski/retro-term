import type { Terminal } from '@xterm/headless'
import { limitClusters } from './cluster-limit'
import { clusters, signsOf } from './clusters'

/** Makes the terminal write what belongs together in one place (TEXT-08). */
export function useClusters(terminal: Terminal): void {
  terminal.unicode.register(clusters)
  terminal.unicode.activeVersion = clusters.version
  limitClusters(terminal)
}

/** Columns that one grapheme takes: 1 or 2. */
export const textWidth = (grapheme: string): 1 | 2 => (signsOf(grapheme).some(({ width }) => width === 2) ? 2 : 1)

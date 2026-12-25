import type { IBufferCell, Terminal } from '@xterm/headless'
import type { LinkRequest, LinkStore } from './link-store'

/** What is used here of the inside of @xterm/headless 6.0.0. */
interface Internals {
  readonly _inputHandler: { readonly _oscLinkService: { registerLink(link: LinkRequest): number } }
}
interface CellInternals {
  readonly fg: number
  readonly extended: { readonly urlId: number }
  hasExtendedAttrs(): number
}
type LinkedCell = IBufferCell & CellInternals

const UNDERLINE = 0x10000000

/**
 * xterm notes the number of the open link in every cell it writes, and takes it along wherever the cell goes. Its own
 * list of targets, though, holds a marker for each line of each link and grows with the output (NFR-09), so ours
 * takes its place.
 */
export function keepLinksIn(store: LinkStore, terminal: Terminal): void {
  const { _core: { _inputHandler: { _oscLinkService: service } } } = terminal as Terminal & { readonly _core: Internals }
  service.registerLink = (link) => store.add(link)
}

/** The number of the link a cell belongs to, for LinkStore.get(); 0 for none. */
export function linkNumber(cell: IBufferCell): number {
  const linked = cell as LinkedCell
  return linked.hasExtendedAttrs() === 0 ? 0 : linked.extended.urlId
}

/** Whether the program has underlined it. xterm says so of every link. */
export const isUnderlined = (cell: IBufferCell): boolean => ((cell as LinkedCell).fg & UNDERLINE) !== 0

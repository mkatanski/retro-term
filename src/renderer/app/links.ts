import type { RetroTermBridge } from '@shared/ipc'
import type { CellGrid } from '../contracts/cell-grid'
import type { Osd } from '../effects'
import type { PointerLinks, ScreenGeometry } from '../input'
import { createLinkPointer, createUnderline, targetWords } from '../links'
import type { TerminalSession } from '../terminal'

export interface LinksOptions {
  readonly window: Window
  readonly surface: HTMLElement
  readonly geometry: () => ScreenGeometry
  /** Of the channel shown. */
  readonly terminal: () => TerminalSession
  readonly bridge: { readonly links: RetroTermBridge['links']; readonly menu: Pick<RetroTermBridge['menu'], 'popUp'> }
  readonly osd: Pick<Osd, 'hold' | 'notice'>
  readonly now: () => number
  readonly wake: () => void
}

export interface Links extends PointerLinks {
  /** Once per frame: the picture of the terminal with the link under the pointer. The session is null while something else is shown. */
  draw(grid: CellGrid, session: TerminalSession | null): CellGrid
  /** Opens the menu for what is under the pointer (INPUT-12). */
  readonly popUp: (event: MouseEvent) => void
}

/** What the monitor does with links. Make it before listenToUser(), which keeps some events for itself. */
export function createLinks({ window, surface, geometry, terminal, bridge, osd, now, wake }: LinksOptions): Links {
  const pointer = createLinkPointer({ window, surface, geometry, onChange: wake })
  const underline = createUnderline()

  const ask = async (target: string): Promise<void> => {
    let outcome = 'refused'
    try {
      outcome = await bridge.links.open(target)
    } catch (error) {
      console.warn('The link could not be opened', error)
    }
    if (outcome !== 'refused') return
    osd.notice('LINK REFUSED', now())
    wake()
  }

  return {
    draw(grid, session) {
      const link = pointer.look(session)
      const cursor = link === null ? '' : 'pointer'
      if (surface.style.cursor !== cursor) surface.style.cursor = cursor
      osd.hold(link?.isHidden === true && pointer.cell !== null ? { text: targetWords(link.target), at: pointer.cell } : null)
      return underline.apply(grid, link)
    },
    pressed: (event) => pointer.pressed(event),
    open: (target) => { void ask(target) },
    popUp: (event) => {
      bridge.menu.popUp({ hasSelection: !terminal().selection.isEmpty, link: pointer.at(event) })
    },
  }
}

import { commandInfo, type MenuCommand } from '@shared/commands'
import type { PopUpContext } from '@shared/ipc'

/** Fits Electron's menu template. */
export type PopUpItem =
  | { readonly type: 'separator' }
  | { readonly id: string; readonly label: string; readonly enabled: boolean; readonly click: () => void }

export interface PopUpActions {
  readonly onCommand: (command: MenuCommand) => void
  readonly openLink: (target: string) => void
  readonly copyText: (text: string) => void
}

/** Shows a menu at the pointer. */
export interface PopUp {
  show(items: readonly PopUpItem[]): void
}

const SEPARATOR: PopUpItem = { type: 'separator' }

/** The menu under the pointer (INPUT-12). */
export function createPopUpItems({ hasSelection, link }: PopUpContext, { onCommand, openLink, copyText }: PopUpActions): PopUpItem[] {
  const item = (id: MenuCommand, enabled = true): PopUpItem => ({
    id, label: commandInfo(id).label, enabled, click: () => { onCommand(id) },
  })
  const forLink: readonly PopUpItem[] = link === null ? [] : [
    { id: 'open-link', label: 'Open Link', enabled: true, click: () => { openLink(link) } },
    { id: 'copy-link', label: 'Copy Link', enabled: true, click: () => { copyText(link) } },
    SEPARATOR,
  ]
  return [...forLink, item('copy', hasSelection), item('paste'), item('select-all'), SEPARATOR, item('find'), SEPARATOR, item('clear')]
}

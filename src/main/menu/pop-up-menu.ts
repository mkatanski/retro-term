import { commandInfo, type MenuCommand } from '@shared/commands'
import type { PopUpContext } from '@shared/ipc'
import type { FoundFile } from '../look-up/file-finder'
import { quotedLabel } from './pop-up-label'

/** Fits Electron's menu template. */
export type PopUpItem =
  | { readonly type: 'separator' }
  | { readonly id: string; readonly label: string; readonly enabled: boolean; readonly click: () => void }

export interface PopUpActions {
  readonly onCommand: (command: MenuCommand) => void
  readonly openLink: (target: string) => void
  readonly copyText: (text: string) => void
  /** Shows the word in the dictionary (APP-16). */
  readonly define: (word: string) => void
  /** Shows the file in Quick Look (APP-16). */
  readonly preview: (file: FoundFile) => void
}

/** What lies under the pointer. */
export interface PopUpSubject extends Pick<PopUpContext, 'hasSelection' | 'link' | 'word'> {
  readonly file: FoundFile | null
}

/** Shows a menu at the pointer. */
export interface PopUp {
  /** `onClosed` comes after the click on an item. */
  show(items: readonly PopUpItem[], onClosed: () => void): void
}

const SEPARATOR: PopUpItem = { type: 'separator' }

/** The menu under the pointer (INPUT-12). */
export function createPopUpItems({ hasSelection, link, word, file }: PopUpSubject, actions: PopUpActions): PopUpItem[] {
  const { onCommand, openLink, copyText, define, preview } = actions
  const item = (id: MenuCommand, enabled = true): PopUpItem => ({
    id, label: commandInfo(id).label, enabled, click: () => { onCommand(id) },
  })
  const forLink: readonly PopUpItem[] = link === null ? [] : [
    { id: 'open-link', label: 'Open Link', enabled: true, click: () => { openLink(link) } },
    { id: 'copy-link', label: 'Copy Link', enabled: true, click: () => { copyText(link) } },
    SEPARATOR,
  ]
  const forWord: readonly PopUpItem[] = word === undefined ? [] : [
    { id: 'look-up', label: quotedLabel('Look Up', word), enabled: true, click: () => { define(word) } },
  ]
  const forFile: readonly PopUpItem[] = file === null ? [] : [
    { id: 'quick-look', label: quotedLabel('Quick Look', file.name), enabled: true, click: () => { preview(file) } },
  ]
  const forText = [...forWord, ...forFile]
  return [...forLink, ...forText, ...(forText.length === 0 ? [] : [SEPARATOR]), item('copy', hasSelection), item('paste'), item('select-all'), SEPARATOR, item('find'), SEPARATOR, item('clear')]
}

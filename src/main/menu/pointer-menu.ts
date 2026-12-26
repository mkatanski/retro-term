import type { PopUpContext } from '@shared/ipc'
import type { FileFinder } from '../look-up/file-finder'
import type { LookUpDesk } from '../look-up/look-up-desk'
import { createPopUpItems, type PopUp, type PopUpActions } from './pop-up-menu'

export interface PointerMenuOptions {
  readonly popUp: PopUp
  readonly lookUp: LookUpDesk
  readonly findFile: FileFinder
  readonly isStillThere: (path: string) => Promise<boolean>
  readonly actions: Omit<PopUpActions, 'define' | 'preview'>
  /** The page may let go of the word that the menu was about. */
  readonly onClosed: () => void
  readonly after: (ms: number, run: () => void) => void
}

/** Until Chromium has fetched the selected word from the page, which takes it a few milliseconds and gives no sign. */
const TIME_TO_READ_MS = 500

/** Opens the menu under the pointer (INPUT-12), with the word and the file that lie there (APP-16). */
export function createPointerMenu({ popUp, lookUp, findFile, isStillThere, actions, onClosed, after }: PointerMenuOptions): (context: PopUpContext) => Promise<void> {
  let latest = 0

  return async ({ files, ...context }) => {
    latest += 1
    const own = latest
    const file = files === undefined ? null : await findFile(files, context.link)
    if (own !== latest) return
    let isReading = false
    const items = createPopUpItems({ ...context, file }, {
      ...actions,
      define: (word) => {
        isReading = true
        lookUp.define(word)
      },
      preview: ({ path, name }) => {
        void isStillThere(path).then((isThere) => { if (isThere) lookUp.preview(path, name) })
      },
    })
    popUp.show(items, () => {
      if (isReading) after(TIME_TO_READ_MS, onClosed)
      else onClosed()
    })
  }
}

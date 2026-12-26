import { hostname } from 'node:os'
import { IPC } from '@shared/ipc'
import { shell, type BrowserWindow } from 'electron'
import type { TextClipboard } from '../clipboard/clipboard'
import type { IpcServices } from '../ipc/register-ipc'
import { createFileFinder, isStillThere } from '../look-up/file-finder'
import { electronLookUp, type LookUpDesk } from '../look-up/look-up-desk'
import { electronPopUp } from '../menu/electron-pop-up'
import { createPointerMenu } from '../menu/pointer-menu'
import type { PopUp } from '../menu/pop-up-menu'
import { electronDesk, type LinkDesk } from './link-desk'
import { createLinkOpener } from './link-opener'

export interface ConnectLinksOptions {
  readonly window: BrowserWindow
  readonly send: (channel: string, payload: unknown) => void
  readonly clipboard: TextClipboard
  /** The home folder of the user. */
  readonly home: string
  /** The program that has the terminal of a shell. */
  readonly jobOf: (session: string) => Promise<string | null>
  /** Stand in for macOS in an e2e run. */
  readonly doubles: { readonly desk: LinkDesk; readonly popUp: PopUp; readonly lookUp: LookUpDesk } | null
}

/** Links and the menu under the pointer, which can open and copy them, too, and looks up words and files (APP-16). */
export function connectLinks({ window, send, clipboard, home, jobOf, doubles }: ConnectLinksOptions): Pick<IpcServices, 'openLink' | 'popUpMenu'> {
  const openLink = createLinkOpener({ desk: doubles?.desk ?? electronDesk(shell), host: hostname })
  const openMenu = createPointerMenu({
    popUp: doubles?.popUp ?? electronPopUp(window),
    lookUp: doubles?.lookUp ?? electronLookUp(window),
    findFile: createFileFinder({ home, host: hostname, jobOf }),
    isStillThere,
    actions: {
      onCommand: (command) => { send(IPC.menuCommand, command) },
      openLink: (target) => { void openLink(target) },
      copyText: (text) => {
        clipboard.writeText(text).catch((error: unknown) => { console.warn('The clipboard could not be used', error) })
      },
    },
    onClosed: () => { send(IPC.menuClosed, null) },
    after: (ms, run) => { setTimeout(run, ms) },
  })
  return { openLink, popUpMenu: (context) => { void openMenu(context) } }
}

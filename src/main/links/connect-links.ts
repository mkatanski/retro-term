import { hostname } from 'node:os'
import { IPC } from '@shared/ipc'
import { shell, type BrowserWindow } from 'electron'
import type { TextClipboard } from '../clipboard/clipboard'
import type { IpcServices } from '../ipc/register-ipc'
import { electronPopUp } from '../menu/electron-pop-up'
import { createPopUpItems, type PopUp } from '../menu/pop-up-menu'
import { electronDesk, type LinkDesk } from './link-desk'
import { createLinkOpener } from './link-opener'

export interface ConnectLinksOptions {
  readonly window: BrowserWindow
  readonly send: (channel: string, payload: unknown) => void
  readonly clipboard: TextClipboard
  /** Stand in for macOS in an e2e run. */
  readonly doubles: { readonly desk: LinkDesk; readonly popUp: PopUp } | null
}

/** Links and the menu under the pointer, which can open and copy them, too. */
export function connectLinks({ window, send, clipboard, doubles }: ConnectLinksOptions): Pick<IpcServices, 'openLink' | 'popUpMenu'> {
  const openLink = createLinkOpener({ desk: doubles?.desk ?? electronDesk(shell), host: hostname })
  const popUp = doubles?.popUp ?? electronPopUp(window)
  return {
    openLink,
    popUpMenu: (context) => {
      popUp.show(createPopUpItems(context, {
        onCommand: (command) => { send(IPC.menuCommand, command) },
        openLink: (target) => { void openLink(target) },
        copyText: (text) => {
          clipboard.writeText(text).catch((error: unknown) => { console.warn('The clipboard could not be used', error) })
        },
      }))
    },
  }
}

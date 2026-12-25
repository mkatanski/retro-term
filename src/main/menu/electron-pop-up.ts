import { Menu, type BrowserWindow } from 'electron'
import type { PopUp } from './pop-up-menu'

export const electronPopUp = (window: BrowserWindow): PopUp => ({
  show: (items) => {
    Menu.buildFromTemplate([...items]).popup({ window })
  },
})

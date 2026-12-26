import { Menu, type BrowserWindow } from 'electron'
import type { PopUp } from './pop-up-menu'

export const electronPopUp = (window: BrowserWindow): PopUp => ({
  show: (items, onClosed) => {
    // It may have been closed while somebody looked for a file.
    if (window.isDestroyed()) return
    // One "&" alone marks a key on other systems, and is left out.
    const shown = items.map((item) => ('label' in item ? { ...item, label: item.label.replaceAll('&', '&&') } : item))
    Menu.buildFromTemplate(shown).popup({ window, callback: onClosed })
  },
})

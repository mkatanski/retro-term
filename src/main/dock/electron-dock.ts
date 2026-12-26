import { join } from 'node:path'
import { nativeImage, type App, type BrowserWindow } from 'electron'
import type { DockTile } from './call-badge'
import type { DockProgressTile } from './dock-progress'
import { DockPresence } from './dock-presence'

/** What Electron takes for a bar without a value, and for none. */
const UNKNOWN = 2
const NONE = -1

export const electronDock = (app: App, window: BrowserWindow): DockTile & DockProgressTile => ({
  bounce: () => app.dock?.bounce('informational') ?? -1,
  cancelBounce: (id) => app.dock?.cancelBounce(id),
  setBadge: (text) => app.dock?.setBadge(text),
  // On macOS the bar belongs to the icon, whichever window it is asked of.
  setProgress: (progress) => {
    if (!window.isDestroyed()) window.setProgressBar(progress === null ? NONE : progress === 'unknown' ? UNKNOWN : progress / 100)
  },
})

/** `refresh`: the icon is back, without what was on it. */
export function electronDockPresence(app: App, refresh: () => void): DockPresence {
  return new DockPresence({
    leave: () => {
      app.dock?.hide()
      // For the second in which Electron ignores the line above.
      app.setActivationPolicy('accessory')
    },
    comeBack: () => {
      void app.dock?.show().then(refresh)
    },
  })
}

/** A packaged app has its icon from its bundle; before that it would be Electron's (ICON-01). */
export function useDevelopmentIcon(app: App): void {
  if (app.isPackaged) return
  const icon = nativeImage.createFromPath(join(app.getAppPath(), 'build/icon.png'))
  if (!icon.isEmpty()) app.dock?.setIcon(icon)
}

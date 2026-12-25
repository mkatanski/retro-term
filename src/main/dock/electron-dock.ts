import { join } from 'node:path'
import { nativeImage, type App } from 'electron'
import type { CallBadge, DockTile } from './call-badge'
import { DockPresence } from './dock-presence'

export const electronDock = (app: App): DockTile => ({
  bounce: () => app.dock?.bounce('informational') ?? -1,
  cancelBounce: (id) => app.dock?.cancelBounce(id),
  setBadge: (text) => app.dock?.setBadge(text),
})

export function electronDockPresence(app: App, badge: CallBadge): DockPresence {
  return new DockPresence({
    leave: () => {
      app.dock?.hide()
      // For the second in which Electron ignores the line above.
      app.setActivationPolicy('accessory')
    },
    comeBack: () => {
      void app.dock?.show().then(() => {
        badge.refresh()
      })
    },
  })
}

/** A packaged app has its icon from its bundle; before that it would be Electron's (ICON-01). */
export function useDevelopmentIcon(app: App): void {
  if (app.isPackaged) return
  const icon = nativeImage.createFromPath(join(app.getAppPath(), 'build/icon.png'))
  if (!icon.isEmpty()) app.dock?.setIcon(icon)
}

import type { App, BrowserWindow } from 'electron'
import type { DockPresence } from '../dock/dock-presence'
import type { DropDownWindow } from './drop-down'

/** The parts of Electron the drop-down needs. */
export interface FloatingWindow
  extends Pick<
    BrowserWindow,
    | 'getBounds' | 'setBounds' | 'setPosition' | 'isVisible' | 'isMinimized' | 'isFullScreen' | 'setFullScreen' | 'setFullScreenable'
    | 'setOpacity' | 'setAlwaysOnTop' | 'setVisibleOnAllWorkspaces' | 'restore' | 'show' | 'hide' | 'isDestroyed'
  > {
  once(event: 'leave-full-screen' | 'restore', listener: () => void): unknown
}
type FloatingApp = Pick<App, 'isActive' | 'focus' | 'hide'>

/**
 * The window of the app as the drop-down moves it. It must have been made with `enableLargerThanScreen`: without it
 * macOS lets no window go above the menu bar.
 */
export function electronDropDownWindow(app: FloatingApp, window: FloatingWindow, dock: DockPresence): DropDownWindow {
  let floating = false
  /** What waits for the window to come out. Null as soon as nothing does, whatever macOS still reports then. */
  let whenReleased: (() => void) | null = null
  const finishRelease = (): void => {
    const ready = whenReleased
    whenReleased = null
    ready?.()
  }
  const goOnReleasing = (): void => {
    if (whenReleased === null) return
    if (window.isFullScreen()) {
      // Within the event Electron still counts the window as being in full screen.
      window.once('leave-full-screen', () => setImmediate(goOnReleasing))
      window.setFullScreen(false)
    } else if (window.isMinimized()) {
      // It has to come out of the Dock; nobody needs to see that.
      window.setOpacity(0)
      window.once('restore', () => {
        if (whenReleased === null) return
        window.hide()
        window.setOpacity(1)
        finishRelease()
      })
      window.restore()
    } else finishRelease()
  }
  // A menu bar lies below pop-up menus, so the window may pass over it.
  const riseAboveMenuBar = (): void => {
    window.setAlwaysOnTop(true, 'pop-up-menu')
  }

  return {
    bounds: () => window.getBounds(),
    setBounds: (bounds) => {
      window.setBounds(bounds)
    },
    // Electron throws at a fraction, and at -0, which is what Math.round() makes of -0.3.
    moveTo: (x, y) => {
      window.setPosition(Math.round(x) + 0, Math.round(y) + 0)
    },
    isInFront: () => app.isActive() && window.isVisible() && !window.isMinimized(),
    isAppActive: () => app.isActive(),
    isVisible: () => window.isVisible(),
    release: (ready) => {
      whenReleased = ready
      goOnReleasing()
    },
    stopRelease: () => {
      if (whenReleased === null) return
      whenReleased = null
      if (!window.isDestroyed()) window.setOpacity(1)
    },
    float: () => {
      floating = true
      // Only an app without a Dock icon may show a window over somebody else's full-screen space.
      dock.leave()
      window.setFullScreenable(false)
      // Without the last option Electron would change the Dock itself, each time.
      window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
      riseAboveMenuBar()
    },
    travel: riseAboveMenuBar,
    settle: () => {
      window.setAlwaysOnTop(true, 'floating')
    },
    becomeOrdinary: () => {
      floating = false
      window.setAlwaysOnTop(false)
      window.setVisibleOnAllWorkspaces(false, { visibleOnFullScreen: false, skipTransformProcessType: true })
      window.setFullScreenable(true)
      dock.comeBackSoon()
    },
    present: () => {
      if (!floating) dock.comeBackNow()
      if (window.isMinimized()) window.restore()
      window.show()
      app.focus({ steal: true })
    },
    hide: () => {
      window.hide()
    },
    // A hidden window alone would leave the app in use, with nothing to type into.
    handBack: () => {
      app.hide()
    },
  }
}

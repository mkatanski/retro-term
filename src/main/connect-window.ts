import { cpus } from 'node:os'
import { resolveShortcuts } from '@shared/commands'
import { IPC, type WindowCommand } from '@shared/ipc'
import { app, globalShortcut, screen, systemPreferences, type BrowserWindow } from 'electron'
import { CallBadge } from './dock/call-badge'
import { electronDock, electronDockPresence, useDevelopmentIcon } from './dock/electron-dock'
import { RecordingDock } from './dock/recording-dock'
import { DropDown } from './drop-down/drop-down'
import { electronDropDownWindow } from './drop-down/electron-drop-down-window'
import { FakeDropDownWindow } from './drop-down/fake-drop-down-window'
import type { IpcServices } from './ipc/register-ipc'
import type { RunMode } from './run-mode'
import type { SettingsStore } from './settings/settings-store'
import { FakeRegistrar } from './shortcuts/fake-registrar'
import { GlobalKey } from './shortcuts/global-key'
import { ShortcutCapture } from './shortcuts/shortcut-capture'
import { listProcesses } from './system/list-processes'
import { LoadMeter } from './system/load-meter'
import { ProcessWatch } from './system/process-watch'
import { listDisplays } from './window/main-window'
import { PlaceReporter, placeOnDisplay } from './window/window-place'
import { watchVisibility } from './window/window-visibility'

export interface ConnectWindowOptions {
  readonly window: BrowserWindow
  readonly mode: RunMode
  readonly settings: SettingsStore
  readonly send: (channel: string, payload: unknown) => void
}

export interface WindowServices
  extends Pick<IpcServices, 'onCallsWaiting' | 'watchProcesses' | 'captureShortcut' | 'dropDownState' | 'onWindowCommand'> {
  readonly onDropDown: () => void
  /** While true the bounds of the window are not to be remembered. */
  readonly isAway: () => boolean
  /** The page was loaded anew or has crashed, and with it everything it had asked for. */
  readonly onPageLost: () => void
}

/** Connects the services that live and die with the window. In an e2e run doubles stand in for all that others could notice. */
export function connectWindow({ window, mode, settings, send }: ConnectWindowOptions): WindowServices {
  const contents = window.webContents
  const doubles = mode.e2e
    ? {
        dock: new RecordingDock(),
        shortcuts: new FakeRegistrar(mode.takenShortcut === null ? [] : [mode.takenShortcut]),
        dropDown: new FakeDropDownWindow(window.getBounds()),
      }
    : null

  const badge = new CallBadge(doubles?.dock ?? electronDock(app), { inFront: app.isActive(), enabled: settings.get().callDock })
  const dropDown = new DropDown({
    window: doubles?.dropDown ?? electronDropDownWindow(app, window, electronDockPresence(app, badge)),
    displays: { all: listDisplays, underPointer: () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) },
    hidesOnLeave: () => settings.get().dropDownHides,
    atOnce: () => settings.get().effects === 'off' || (!mode.e2e && systemPreferences.getAnimationSettings().prefersReducedMotion),
    now: () => performance.now() / 1000,
    onSummon: () => { send(IPC.windowLowered, null) },
  })
  const globalKey = new GlobalKey({
    registrar: doubles?.shortcuts ?? globalShortcut,
    onPress: () => {
      dropDown.press()
    },
    onState: (state) => {
      send(IPC.dropDownChanged, state)
    },
  })
  const capture = new ShortcutCapture({
    // The hidden window of a test never has the focus.
    mayStart: () => mode.e2e || window.isFocused(),
    apply: (on) => {
      if (!contents.isDestroyed()) contents.setIgnoreMenuShortcuts(on)
      globalKey.suspend(on)
    },
  })
  const processes = new ProcessWatch({
    list: listProcesses,
    onList: (list) => {
      send(IPC.processes, list)
    },
  })
  const load = new LoadMeter({
    cores: cpus,
    onChange: (value) => {
      send(IPC.systemLoad, value)
    },
  })
  const place = new PlaceReporter({
    read: () => {
      const bounds = window.getBounds()
      return placeOnDisplay(bounds, screen.getDisplayMatching(bounds).bounds)
    },
    send: (value) => {
      send(IPC.windowPlace, value)
    },
  })

  const applySettings = (): void => {
    const current = settings.get()
    badge.setEnabled(current.callDock)
    globalKey.set(resolveShortcuts(current.shortcuts)['drop-down'])
  }
  applySettings()
  settings.onChange(applySettings)

  const setInUse = (inUse: boolean): void => {
    badge.setInFront(inUse)
    if (!inUse) {
      dropDown.appLeft()
      return
    }
    dropDown.appCame()
    globalKey.retry()
  }
  app.on('did-become-active', () => { setInUse(true) })
  app.on('did-resign-active', () => { setInUse(false) })
  const onDisplayChange = (): void => {
    dropDown.displaysChanged()
    place.moved()
  }
  screen.on('display-added', onDisplayChange)
  screen.on('display-removed', onDisplayChange)
  screen.on('display-metrics-changed', onDisplayChange)

  window.on('move', () => { place.moved() })
  window.on('resize', () => { place.moved() })
  window.on('blur', () => { capture.end() })
  contents.on('dom-ready', () => {
    place.announce()
    const known = mode.load ?? load.load
    if (known !== null) send(IPC.systemLoad, known)
  })
  watchVisibility(window, mode.e2e || window.isVisible(), (visible) => {
    processes.setVisible(visible)
    load.setActive(visible && !mode.e2e)
  })
  window.once('closed', () => {
    capture.end()
    globalKey.dispose()
    dropDown.dispose()
    place.dispose()
    screen.off('display-added', onDisplayChange)
    screen.off('display-removed', onDisplayChange)
    screen.off('display-metrics-changed', onDisplayChange)
  })

  if (doubles === null) {
    useDevelopmentIcon(app)
    const show = (): void => { dropDown.showOrdinary() }
    // The shortcut may have been faster than the page.
    window.once('ready-to-show', () => {
      if (!dropDown.holdsWindow) show()
    })
    // A second start hands over to this one; the other is a click in the Dock.
    app.on('second-instance', show)
    app.on('activate', show)
  } else {
    doubles.dropDown.onActiveChange = setInUse
    globalThis.retroTermMain = {
      ...doubles,
      get recordsShortcut() {
        return capture.isOn
      },
    }
  }

  const onWindowCommand = (command: WindowCommand): void => {
    if (command === 'close') window.close()
    // Both would bring a hidden window onto the screen.
    else if (mode.e2e) return
    // Hanging from the top edge, or on its way, it can only go up again.
    else if (dropDown.holdsWindow) {
      if (command === 'minimize') dropDown.raise()
    } else if (command === 'minimize') window.minimize()
    else window.setFullScreen(!window.isFullScreen())
  }

  return {
    onCallsWaiting: (count) => { badge.setCalls(count) },
    watchProcesses: (on) => { processes.setWatched(on) },
    captureShortcut: (on) => { capture.set(on) },
    dropDownState: () => globalKey.state,
    onWindowCommand,
    onDropDown: () => { dropDown.press() },
    isAway: () => dropDown.holdsWindow,
    onPageLost: () => {
      capture.end()
      processes.setWatched(false)
      badge.setCalls(0)
    },
  }
}

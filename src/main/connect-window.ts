import { cpus } from 'node:os'
import { resolveShortcuts } from '@shared/commands'
import { IPC, type WindowCommand } from '@shared/ipc'
import { app, globalShortcut, powerMonitor, screen, systemPreferences, type BrowserWindow } from 'electron'
import { formOf } from '../renderer/chassis/layout'
import type { TextClipboard } from './clipboard/clipboard'
import { CloseGuard } from './close/close-guard'
import { electronCloseDialog } from './close/electron-close-dialog'
import { FakeCloseDialog } from './close/fake-close-dialog'
import { CallBadge } from './dock/call-badge'
import { DockProgressBar } from './dock/dock-progress'
import { electronDock, electronDockPresence, useDevelopmentIcon } from './dock/electron-dock'
import { RecordingDock } from './dock/recording-dock'
import { DropDown } from './drop-down/drop-down'
import { electronDropDownWindow } from './drop-down/electron-drop-down-window'
import { FakeDropDownWindow } from './drop-down/fake-drop-down-window'
import type { IpcServices } from './ipc/register-ipc'
import { connectLinks } from './links/connect-links'
import { RecordingDesk } from './links/recording-desk'
import { RecordingLookUp } from './look-up/recording-look-up'
import { RecordingPopUp } from './menu/recording-pop-up'
import type { RunMode } from './run-mode'
import { connectSecureInput } from './secure-input/connect-secure-input'
import { RecordingSecureSwitch } from './secure-input/recording-secure-switch'
import type { SecureInput } from './secure-input/secure-input'
import type { AppleEvents } from './scripting/apple-events'
import { connectScripting, type Scripting } from './scripting/connect-scripting'
import { FakeAppleEvents } from './scripting/fake-apple-events'
import type { SettingsStore } from './settings/settings-store'
import { FakeRegistrar } from './shortcuts/fake-registrar'
import { GlobalKey } from './shortcuts/global-key'
import { ShortcutCapture } from './shortcuts/shortcut-capture'
import { listProcesses } from './system/list-processes'
import { LoadMeter } from './system/load-meter'
import { ProcessWatch } from './system/process-watch'
import { FakeFullScreen } from './window/fake-full-screen'
import { FullScreenReporter } from './window/full-screen'
import { listDisplays, workAreaOf } from './window/main-window'
import { WindowForm } from './window/window-form'
import { PlaceReporter, placeOnDisplay } from './window/window-place'
import { watchVisibility } from './window/window-visibility'

export interface ConnectWindowOptions {
  readonly window: BrowserWindow
  readonly mode: RunMode
  readonly settings: SettingsStore
  readonly send: (channel: string, payload: unknown) => void
  /** The programs that end with the window. */
  readonly jobs: () => Promise<readonly string[]>
  readonly clipboard: TextClipboard
  /** The terminal device of a shell. */
  readonly terminalOf: (id: string) => string | null
  /** WindowServices.secureInput has another state. */
  readonly onSecureInput: () => void
  /** What the names of files are looked up with (APP-16). */
  readonly home: string
  readonly jobOf: (session: string) => Promise<string | null>
  /** Scripts of the user (SCRIPT-01). */
  readonly appleEvents: AppleEvents
}

export interface WindowServices
  extends Pick<IpcServices, 'onCallsWaiting' | 'onDockProgress' | 'watchProcesses' | 'captureShortcut' | 'dropDownState' | 'onWindowCommand' | 'openLink' | 'popUpMenu'> {
  /** While true the bounds of the window are not to be remembered. */
  readonly isAway: () => boolean
  readonly secureInput: Pick<SecureInput, 'state' | 'show' | 'touched' | 'gone' | 'toggle'>
  readonly scripting: Pick<Scripting, 'isThere' | 'answer'>
  /** The page was loaded anew or has crashed, and with it everything it had asked for. */
  readonly onPageLost: () => void
}

/** Connects the services that live and die with the window. In an e2e run doubles stand in for all that others could notice. */
export function connectWindow({ window, mode, settings, send, jobs, clipboard, terminalOf, onSecureInput, home, jobOf, appleEvents }: ConnectWindowOptions): WindowServices {
  const contents = window.webContents
  const doubles = mode.e2e
    ? {
        dock: new RecordingDock(),
        shortcuts: new FakeRegistrar(mode.takenShortcut === null ? [] : [mode.takenShortcut]),
        dropDown: new FakeDropDownWindow(window.getBounds()),
        closeDialog: new FakeCloseDialog(),
        fullScreen: new FakeFullScreen(),
        desk: new RecordingDesk(),
        lookUp: new RecordingLookUp(),
        popUp: new RecordingPopUp(),
        secureInput: new RecordingSecureSwitch(),
        appleEvents: new FakeAppleEvents(appleEvents),
      }
    : null

  const dock = doubles?.dock ?? electronDock(app, window)
  const dockState = { inFront: app.isActive(), enabled: settings.get().callDock }
  const badge = new CallBadge(dock, dockState)
  const progress = new DockProgressBar(dock, dockState)
  const refreshDock = (): void => {
    badge.refresh()
    progress.refresh()
  }
  const form = (): ReturnType<typeof formOf> => formOf(settings.get())
  const isFullScreen = (): boolean => doubles?.fullScreen.isOn ?? window.isFullScreen()
  const dropDown = new DropDown({
    window: doubles?.dropDown ?? electronDropDownWindow(app, window, electronDockPresence(app, refreshDock)),
    displays: { all: listDisplays, underPointer: () => screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) },
    form,
    hidesOnLeave: () => settings.get().dropDownHides && !closeGuard.isAsking,
    atOnce: () => settings.get().effects === 'off' || (!mode.e2e && systemPreferences.getAnimationSettings().prefersReducedMotion),
    now: () => performance.now() / 1000,
    onSummon: () => { send(IPC.windowLowered, null) },
  })
  const closeGuard = new CloseGuard({
    window,
    dialog: doubles?.closeDialog ?? electronCloseDialog(window),
    jobs,
    confirms: () => settings.get().confirmClose,
    present: () => {
      if (!window.isVisible() || window.isMinimized()) dropDown.showOrdinary()
    },
    now: () => performance.now(),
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

  const fullScreen = new FullScreenReporter({
    read: isFullScreen,
    send: (on) => {
      send(IPC.windowFullScreen, on)
    },
  })
  const windowForm = new WindowForm({ window, form, workAreaOf, isAway: () => isFullScreen() || dropDown.holdsWindow })

  const { secureInput, setInUse: useSecureInput } = connectSecureInput({
    window, settings, terminalOf, double: doubles?.secureInput ?? null,
    onChange: (state) => {
      send(IPC.secureInputChanged, state)
      onSecureInput()
    },
  })

  const applySettings = (): void => {
    const current = settings.get()
    badge.setEnabled(current.callDock)
    progress.setEnabled(current.callDock)
    globalKey.set(resolveShortcuts(current.shortcuts)['drop-down'])
    windowForm.update()
  }
  applySettings()
  settings.onChange(applySettings)

  const setInUse = (inUse: boolean): void => {
    badge.setInFront(inUse)
    progress.setInFront(inUse)
    useSecureInput(inUse)
    if (!inUse) {
      dropDown.appLeft()
      return
    }
    dropDown.appCame()
    globalKey.retry()
  }
  app.on('did-become-active', () => { setInUse(true) })
  app.on('did-resign-active', () => { setInUse(false) })
  const onSystemEnd = (): void => { closeGuard.systemEnds() }
  powerMonitor.on('shutdown', onSystemEnd)
  const onDisplayChange = (): void => {
    dropDown.displaysChanged()
    place.moved()
  }
  screen.on('display-added', onDisplayChange)
  screen.on('display-removed', onDisplayChange)
  screen.on('display-metrics-changed', onDisplayChange)

  const onBounds = (): void => {
    place.moved()
    fullScreen.look()
    windowForm.update()
  }
  window.on('move', onBounds)
  window.on('resize', onBounds)
  window.on('enter-full-screen', () => { fullScreen.changed(true) })
  window.on('leave-full-screen', () => {
    fullScreen.changed(false)
    // Within the event Electron still counts the window as being in full screen.
    setImmediate(() => {
      if (!window.isDestroyed()) windowForm.update()
    })
  })
  window.on('blur', () => { capture.end() })
  contents.on('dom-ready', () => {
    place.announce()
    fullScreen.announce()
    scripting.pageReady()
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
    powerMonitor.off('shutdown', onSystemEnd)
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
    doubles.fullScreen.onChange = onBounds
    globalThis.retroTermMain = {
      ...doubles,
      get recordsShortcut() {
        return capture.isOn
      },
    }
  }

  const onWindowCommand = (command: WindowCommand): void => {
    if (command === 'close') window.close()
    else if (command === 'drop-down') dropDown.press()
    else if (doubles !== null) {
      // The others would bring a hidden window onto the screen.
      if (command === 'full-screen') doubles.fullScreen.set(!doubles.fullScreen.isOn)
    }
    // Hanging from the top edge, or on its way, it can only go up again.
    else if (dropDown.holdsWindow) {
      if (command === 'minimize') dropDown.raise()
    } else if (command === 'minimize') window.minimize()
    else if (command === 'full-screen') window.setFullScreen(!window.isFullScreen())
    else if (window.isMaximized()) window.unmaximize()
    else window.maximize()
  }

  const scripting = connectScripting({
    events: doubles?.appleEvents ?? appleEvents, settings, about: { name: app.name, version: app.getVersion() }, home, jobOf, terminalOf, send, onWindowCommand,
  })

  return {
    ...connectLinks({ window, send, clipboard, home, jobOf, doubles }),
    onCallsWaiting: (count) => { badge.setCalls(count) },
    onDockProgress: (value) => { progress.set(value) },
    watchProcesses: (on) => { processes.setWatched(on) },
    captureShortcut: (on) => { capture.set(on) },
    dropDownState: () => globalKey.state,
    onWindowCommand,
    isAway: () => dropDown.holdsWindow,
    secureInput,
    scripting,
    onPageLost: () => {
      scripting.pageLost()
      capture.end()
      secureInput.letGo()
      processes.setWatched(false)
      badge.setCalls(0)
      progress.set(null)
    },
  }
}

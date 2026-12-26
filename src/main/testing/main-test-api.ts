import type { FakeCloseDialog } from '../close/fake-close-dialog'
import type { RecordingDock } from '../dock/recording-dock'
import type { FakeDropDownWindow } from '../drop-down/fake-drop-down-window'
import type { RecordingDesk } from '../links/recording-desk'
import type { RecordingLookUp } from '../look-up/recording-look-up'
import type { RecordingPopUp } from '../menu/recording-pop-up'
import type { FakeAppleEvents } from '../scripting/fake-apple-events'
import type { RecordingSecureSwitch } from '../secure-input/recording-secure-switch'
import type { FakeRegistrar } from '../shortcuts/fake-registrar'
import type { FakeFullScreen } from '../window/fake-full-screen'

/** What stands in for macOS in an e2e run, as `globalThis.retroTermMain` of the main process. */
export interface MainTestApi {
  readonly dock: RecordingDock
  readonly shortcuts: FakeRegistrar
  readonly dropDown: FakeDropDownWindow
  readonly closeDialog: FakeCloseDialog
  /** The space of its own that macOS gives a window. */
  readonly fullScreen: FakeFullScreen
  /** What opens links. */
  readonly desk: RecordingDesk
  /** The dictionary and Quick Look. */
  readonly lookUp: RecordingLookUp
  /** The menu under the pointer. */
  readonly popUp: RecordingPopUp
  /** Secure keyboard entry, which would count for the whole Mac (SEC-04). */
  readonly secureInput: RecordingSecureSwitch
  /** What sends scripts of the user. */
  readonly appleEvents: FakeAppleEvents
  /** Whether the menu and the global shortcut are deaf because the page records a shortcut. */
  readonly recordsShortcut: boolean
}

declare global {
  var retroTermMain: MainTestApi | undefined
}

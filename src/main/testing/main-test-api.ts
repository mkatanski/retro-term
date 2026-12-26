import type { FakeCloseDialog } from '../close/fake-close-dialog'
import type { RecordingDock } from '../dock/recording-dock'
import type { FakeDropDownWindow } from '../drop-down/fake-drop-down-window'
import type { RecordingDesk } from '../links/recording-desk'
import type { RecordingPopUp } from '../menu/recording-pop-up'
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
  /** The menu under the pointer. */
  readonly popUp: RecordingPopUp
  /** Whether the menu and the global shortcut are deaf because the page records a shortcut. */
  readonly recordsShortcut: boolean
}

declare global {
  var retroTermMain: MainTestApi | undefined
}

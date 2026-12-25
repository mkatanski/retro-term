import type { RecordingDock } from '../dock/recording-dock'
import type { FakeDropDownWindow } from '../drop-down/fake-drop-down-window'
import type { FakeRegistrar } from '../shortcuts/fake-registrar'

/** What stands in for macOS in an e2e run, as `globalThis.retroTermMain` of the main process. */
export interface MainTestApi {
  readonly dock: RecordingDock
  readonly shortcuts: FakeRegistrar
  readonly dropDown: FakeDropDownWindow
  /** Whether the menu and the global shortcut are deaf because the page records a shortcut. */
  readonly recordsShortcut: boolean
}

declare global {
  var retroTermMain: MainTestApi | undefined
}

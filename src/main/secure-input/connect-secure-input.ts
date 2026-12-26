import type { SecureInputState } from '@shared/ipc'
import { app, type BrowserWindow } from 'electron'
import type { SettingsStore } from '../settings/settings-store'
import { electronSecureSwitch } from './electron-secure-switch'
import { createPasswordProbe } from './password-probe'
import type { RecordingSecureSwitch } from './recording-secure-switch'
import { SecureInput } from './secure-input'

export interface ConnectSecureInputOptions {
  readonly window: BrowserWindow
  readonly settings: SettingsStore
  /** The terminal device of a shell. */
  readonly terminalOf: (id: string) => string | null
  /** Stands in for the switch of macOS in an automated run; null in a real one. */
  readonly double: RecordingSecureSwitch | null
  readonly onChange: (state: SecureInputState) => void
}

export interface ConnectedSecureInput {
  readonly secureInput: SecureInput
  /** The app is in front, or another one. */
  readonly setInUse: (inUse: boolean) => void
}

/** Ties secure keyboard entry to the window: every way in which it can lose the keyboard ends it (SEC-01). */
export function connectSecureInput({ window, settings, terminalOf, double, onChange }: ConnectSecureInputOptions): ConnectedSecureInput {
  const secureInput = new SecureInput({
    // The only place where the real one is made (SEC-04).
    keyboard: double ?? electronSecureSwitch(app),
    ask: createPasswordProbe(),
    terminalOf,
    automatic: () => settings.get().secureInput,
    onChange,
  })
  // The hidden window of a test never has the focus.
  const hasKeyboard = (): boolean => double !== null || (!window.isDestroyed() && window.isFocused())
  const lose = (): void => { secureInput.setKeyboard(false) }
  const end = (): void => { secureInput.dispose() }

  const look = (): void => { secureInput.setKeyboard(hasKeyboard()) }

  look()
  settings.onChange(() => { secureInput.settingsChanged() })
  window.on('focus', look)
  window.on('blur', lose)
  // The window tells only when another one becomes the main one. A panel takes the keyboard without that.
  window.webContents.on('focus', look)
  window.webContents.on('blur', lose)
  window.on('hide', lose)
  window.on('minimize', lose)
  window.once('closed', end)
  app.on('will-quit', end)
  return {
    secureInput,
    setInUse: (inUse) => { secureInput.setKeyboard(inUse && hasKeyboard()) },
  }
}

import type { App } from 'electron'
import type { SecureSwitch } from './secure-switch'

/** The real one. Only a run that a person has started may have it (SEC-04). */
export const electronSecureSwitch = (app: Pick<App, 'setSecureKeyboardEntryEnabled'>): SecureSwitch => ({
  set: (on) => { app.setSecureKeyboardEntryEnabled(on) },
})

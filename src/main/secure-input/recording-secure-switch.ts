import type { SecureSwitch } from './secure-switch'

/** Stands in for the switch of macOS in tests (SEC-04) and writes down what it was told. */
export class RecordingSecureSwitch implements SecureSwitch {
  isOn = false
  /** `at`: milliseconds since 1970, which every program on this Mac can tell. */
  readonly calls: { readonly on: boolean; readonly at: number }[] = []

  set(on: boolean): void {
    this.isOn = on
    this.calls.push({ on, at: Date.now() })
  }
}

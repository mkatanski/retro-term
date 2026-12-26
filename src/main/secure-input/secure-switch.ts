/** Secure keyboard entry of macOS. It counts for the whole Mac, so whoever turns it on must turn it off again. */
export interface SecureSwitch {
  /** Called only when it is to change. */
  set(on: boolean): void
}

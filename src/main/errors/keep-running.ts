import type { ErrorLog } from './error-log'

/** The part of Node's `process` this module uses. */
export interface FailingProcess {
  on(event: 'uncaughtException', listener: (error: Error) => void): unknown
}

/**
 * Electron answers an error nobody has caught with a dialog, and goes on once that is closed. Until then the main
 * process stands still, and with it all shells. A lowered monitor even covers the dialog: the app looks frozen. With a
 * listener of our own there is no dialog (APP-12).
 */
export function keepRunning(process: FailingProcess, log: ErrorLog): void {
  process.on('uncaughtException', (error) => {
    console.error(error)
    log.add(error)
  })
}

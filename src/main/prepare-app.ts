import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { App } from 'electron'
import type { RunMode } from './run-mode'

/** Everything that has to be decided before Electron is ready. */
export function prepareApp(app: App, mode: RunMode): void {
  if (mode.e2e) stayInvisible(app)

  const userData = mode.userDataDir ?? (mode.e2e ? mkdtempSync(join(tmpdir(), 'retro-term-e2e-')) : null)
  if (userData !== null) {
    mkdirSync(userData, { recursive: true })
    app.setPath('userData', userData)
  }

  // Without these two WebGPU is refused after the second and third crash of the GPU process.
  app.disableDomainBlockingFor3DAPIs()
  app.commandLine.appendSwitch('disable-gpu-process-crash-limit')

  // A minimised window stops drawing but must go on parsing the output of a running build. Without the
  // first switch its timers run once a second, with only the first one about twelve times.
  app.commandLine.appendSwitch('disable-background-timer-throttling')
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
}

function stayInvisible(app: App): void {
  app.setActivationPolicy('accessory')
  app.dock?.hide()
  // The tests switch the sound on; nobody should hear it.
  app.commandLine.appendSwitch('mute-audio')
  // Electron's own handler opens a dialog.
  process.on('uncaughtException', (error) => {
    console.error(error)
    app.exit(1)
  })
}

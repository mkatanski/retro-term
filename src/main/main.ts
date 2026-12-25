import { existsSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { join } from 'node:path'
import { IPC } from '@shared/ipc'
import { app, clipboard, dialog, ipcMain, protocol, session, systemPreferences, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { version } from '../../package.json'
import { createMemoryClipboard } from './clipboard/clipboard'
import { connectWindow, type WindowServices } from './connect-window'
import { ErrorLog } from './errors/error-log'
import { keepRunning } from './errors/keep-running'
import { JsonFile } from './files/json-file'
import { registerIpc } from './ipc/register-ipc'
import { isTrustedSender } from './ipc/trusted-sender'
import { installMenu } from './menu/install-menu'
import { prepareApp } from './prepare-app'
import { isProcessAlive, spawnNodePty } from './pty/node-pty-spawn'
import { PtyManager } from './pty/pty-manager'
import { quitAfter } from './quit-after'
import { explainRefusedStart } from './refused-start'
import { readRunMode } from './run-mode'
import { SettingsStore } from './settings/settings-store'
import { installShellIntegration } from './shell-integration/install'
import { utf8Lang } from './shell/shell-env'
import { createShellLauncher } from './shell/shell-launcher'
import { denyPermissions, lockDownPages } from './window/lock-down'
import { createMainWindow } from './window/main-window'
import { APP_ORIGIN, APP_SCHEME, APP_URL, createFileResponder } from './window/renderer-source'

const mode = readRunMode(process.env)

// electron-vite serves the page during development. A packaged app takes no address from outside.
const developmentUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const page =
  developmentUrl === undefined ? { url: APP_URL, origin: APP_ORIGIN } : { url: developmentUrl, origin: new URL(developmentUrl).origin }

prepareApp(app, mode)
lockDownPages(app)
protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } },
])
if (app.requestSingleInstanceLock()) void app.whenReady().then(start)
else giveWay()

/** Another instance has been told to come to the front, or none can run. */
function giveWay(): void {
  const problem = explainRefusedStart(app.getPath('userData'))
  if (problem === null) {
    app.quit()
    return
  }
  if (mode.e2e) console.error(problem)
  else dialog.showErrorBox('Retro-Term cannot start', problem)
  app.exit(1)
}

function start(): void {
  // A held key repeats instead of offering accents. Registered defaults are gone when the process ends.
  systemPreferences.registerDefaults({ ApplePressAndHoldEnabled: false })
  denyPermissions(session.defaultSession)
  protocol.handle(APP_SCHEME, createFileResponder(join(import.meta.dirname, '../renderer')))

  const userData = app.getPath('userData')
  const settingsFile = new JsonFile(join(userData, 'settings.json'))
  const boundsFile = new JsonFile(join(userData, 'window.json'))
  const settings = new SettingsStore(settingsFile)

  const ptys = new PtyManager({
    launch: createShellLauncher({
      env: process.env,
      home: homedir(),
      accountShell: userInfo().shell,
      version,
      lang: utf8Lang(app.getSystemLocale(), (locale) => existsSync(`/usr/share/locale/${locale}`)),
      integration: installShellIntegration(join(userData, 'shell-integration')),
    }),
    spawn: spawnNodePty,
    isAlive: isProcessAlive,
    onData: (event) => {
      send(IPC.ptyData, event)
    },
    onExit: (event) => {
      send(IPC.ptyExit, event)
    },
  })

  const window = createMainWindow({
    boundsFile,
    preload: join(import.meta.dirname, '../preload/preload.cjs'),
    hidden: mode.e2e,
    onPageLost: () => {
      void ptys.killAll()
      services.onPageLost()
    },
    isAway: () => services.isAway(),
  })
  const contents = window.webContents
  const send = (channel: string, payload: unknown): void => {
    if (!contents.isDestroyed()) contents.send(channel, payload)
  }
  const services: WindowServices = connectWindow({ window, mode, settings, send })

  registerIpc(ipcMain, (event: IpcMainEvent | IpcMainInvokeEvent) => isTrustedSender(event, page.origin), {
    info: {
      e2e: mode.e2e,
      version,
      skipBoot: mode.skipBoot,
      simulateNoGpu: mode.simulateNoGpu,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
    },
    ptys,
    settings,
    clipboard: mode.e2e ? createMemoryClipboard() : clipboard,
    onWindowCommand: services.onWindowCommand,
    onCallsWaiting: services.onCallsWaiting,
    watchProcesses: services.watchProcesses,
    captureShortcut: services.captureShortcut,
    dropDownState: services.dropDownState,
  })
  settings.onChange((changed) => {
    send(IPC.settingsChanged, changed)
  })
  installMenu({
    developer: developmentUrl !== undefined,
    settings,
    onCommand: (command) => {
      send(IPC.menuCommand, command)
    },
    onWindowCommand: services.onWindowCommand,
    onDropDown: services.onDropDown,
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
  app.on('will-quit', () => {
    settingsFile.flush()
    boundsFile.flush()
  })
  quitAfter(app, () => ptys.killAll())

  // Not earlier: without a window, Electron's dialog is the only thing the user would see of an error.
  if (!mode.e2e) keepRunning(process, new ErrorLog(join(userData, 'errors.log'), () => new Date()))

  let closing = false
  window.once('close', () => {
    closing = true
  })
  window.loadURL(page.url).catch((error: unknown) => {
    // Closing the window while it loads ends the loading, too.
    if (closing) return
    console.error('Could not load the page:', error)
    app.exit(1)
  })
}

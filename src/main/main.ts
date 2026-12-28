import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { homedir, tmpdir, userInfo } from 'node:os'
import { basename, join } from 'node:path'
import { IPC } from '@shared/ipc'
import { app, clipboard, dialog, ipcMain, protocol, session, systemPreferences, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { version } from '../../package.json'
import { formOf } from '../renderer/chassis/layout'
import { createApiService } from './api/api-service'
import { connectStream } from './api/connect-stream'
import { ChannelKeeper } from './channels/channel-keeper'
import { createMemoryClipboard } from './clipboard/clipboard'
import { connectWindow, type WindowServices } from './connect-window'
import { ErrorLog } from './errors/error-log'
import { keepRunning } from './errors/keep-running'
import { JsonFile } from './files/json-file'
import { registerIpc } from './ipc/register-ipc'
import { isTrustedSender } from './ipc/trusted-sender'
import { installMenu } from './menu/install-menu'
import { createPictureReader } from './pictures/read-picture-file'
import { prepareApp } from './prepare-app'
import { loadNativeAddon } from './native/native-addon'
import { createJobFinder } from './pty/find-job'
import { isProcessAlive, spawnNodePty } from './pty/node-pty-spawn'
import { PtyManager } from './pty/pty-manager'
import { quitAfter } from './quit-after'
import { explainRefusedStart } from './refused-start'
import { readRunMode } from './run-mode'
import { receiveAppleEvents } from './scripting/apple-events'
import { SettingsStore } from './settings/settings-store'
import { dayOf, TrustedServers } from './servers'
import { createSharedPictureReader } from './shared-memory/read-shared-picture'
import { installShellIntegration } from './shell-integration/install'
import { installCommands, pathWith } from './shell-integration/install-commands'
import { utf8Lang } from './shell/shell-env'
import { createShellLauncher } from './shell/shell-launcher'
import { createStartCheck } from './shell/start-check'
import { listShells } from './shell/shell-list'
import { denyPermissions, lockDownPages } from './window/lock-down'
import { createMainWindow } from './window/main-window'
import { APP_ORIGIN, APP_SCHEME, APP_URL, createFileResponder } from './window/renderer-source'
import { createShadowKeeper } from './window/window-shadow'

const mode = readRunMode(process.env)

// electron-vite serves the page during development. A packaged app takes no address from outside.
const developmentUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const page =
  developmentUrl === undefined ? { url: APP_URL, origin: APP_ORIGIN } : { url: developmentUrl, origin: new URL(developmentUrl).origin }

// First of all: as long as nobody listens, Cocoa itself would answer a script, and an exception of it ends the app.
const addon = loadNativeAddon()
const appleEvents = receiveAppleEvents(app.isPackaged ? addon : null)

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
  const channelsFile = new JsonFile(join(userData, 'channels.json'), 0o600)
  const settings = new SettingsStore(settingsFile)

  const api = createApiService({
    folders: [tmpdir(), '/tmp'],
    onRequest: (request) => {
      send(IPC.apiRequest, request)
    },
    onGone: (client) => {
      send(IPC.apiGone, client)
    },
  })
  api.turn(settings.get().api)
  const trusted = new TrustedServers({ file: new JsonFile(join(userData, 'trusted-servers.json'), 0o600), today: () => dayOf(new Date()) })
  const stream = connectStream({
    admit: api.admit, ptys: () => ptys, send: (channel, payload) => { send(channel, payload) }, secret: () => randomBytes(16).toString('hex'), trusted,
    startedAs: (pid) => addon?.startedAs(pid) ?? null,
  })
  stream.applySettings(settings.get())
  const commands = installCommands([join(userData, 'shell-integration/bin'), join(homedir(), 'Library/Caches', basename(userData), 'bin')])
  const { username, shell: accountShell } = userInfo()
  const ptys: PtyManager = new PtyManager({
    launch: createShellLauncher({
      env: process.env,
      home: homedir(),
      accountShell,
      chosenShell: () => settings.get().shell,
      version,
      lang: utf8Lang(app.getSystemLocale(), (locale) => existsSync(`/usr/share/locale/${locale}`)),
      integration: installShellIntegration(join(userData, 'shell-integration')),
      extraEnv: (id) => ({ ...api.variables(id), ...pathWith(commands, process.env.PATH) }),
    }),
    spawn: spawnNodePty,
    isAlive: isProcessAlive,
    onData: (event) => {
      send(IPC.ptyData, event)
      services.secureInput.touched(event.id)
    },
    onExit: (event) => {
      send(IPC.ptyExit, event)
    },
    onGone: (id) => {
      stream.desk.endSession(id)
      api.endSession(id)
      services.secureInput.gone(id)
    },
    onRest: (id, on) => {
      stream.desk.rest(id, on)
      api.rest(id, on)
      if (on) services.secureInput.gone(id)
    },
    recall: (channel) => channels.recall(channel),
    canStart: createStartCheck(),
    findJob: createJobFinder(),
  })
  const channels = new ChannelKeeper({
    file: channelsFile,
    isOn: () => settings.get().restoreChannels,
    startedAs: (id) => ptys.startedAs(id),
  })

  const window = createMainWindow({
    boundsFile,
    preload: join(import.meta.dirname, '../preload/preload.cjs'),
    form: formOf(settings.get()),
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
  const texts = mode.e2e ? createMemoryClipboard() : clipboard
  const services: WindowServices = connectWindow({
    window, mode, settings, send, jobs: () => ptys.jobs(), clipboard: texts, terminalOf: (id) => ptys.terminalOf(id),
    onSecureInput: () => { menu.showTicks() },
    home: homedir(), jobOf: (id) => ptys.job(id), appleEvents,
  })

  const mayReadPictures = (): boolean => settings.get().pictureFiles
  const readPictureFile = createPictureReader({ isOn: mayReadPictures, temporaryFolders: [tmpdir(), '/tmp', '/var/tmp'] })
  const readSharedPicture = createSharedPictureReader({
    isOn: mayReadPictures, memory: addon, now: () => performance.now() / 1_000,
    wait: (seconds) => new Promise((resolve) => { setTimeout(resolve, seconds * 1_000) }),
  })

  registerIpc(ipcMain, (event: IpcMainEvent | IpcMainInvokeEvent) => isTrustedSender(event, page.origin), {
    info: {
      e2e: mode.e2e,
      version,
      skipBoot: mode.skipBoot,
      simulateNoGpu: mode.simulateNoGpu,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      scripting: services.scripting.isThere,
      sharedMemory: addon !== null,
    },
    ptys,
    channels: { restored: () => channels.restored(), remember: (open) => { channels.remember(open) } },
    settings,
    clipboard: texts,
    onWindowCommand: services.onWindowCommand,
    onCallsWaiting: services.onCallsWaiting,
    onDockProgress: services.onDockProgress,
    watchProcesses: services.watchProcesses,
    captureShortcut: services.captureShortcut,
    dropDownState: services.dropDownState,
    listShells: () => listShells({ env: process.env, chosen: settings.get().shell, account: accountShell }, { home: homedir(), user: username }),
    openLink: services.openLink,
    readPicture: (request) => (request.kind === 'memory' ? readSharedPicture(request) : readPictureFile(request)),
    popUpMenu: services.popUpMenu,
    secureInput: services.secureInput,
    onWindowDrawn: createShadowKeeper({
      invalidate: () => {
        if (!window.isDestroyed()) window.invalidateShadow()
      },
      after: (delay, run) => {
        const timer = setTimeout(run, delay)
        return () => { clearTimeout(timer) }
      },
    }),
    api,
    stream: stream.desk,
    trusted,
    onScriptAnswer: services.scripting.answer,
  })
  settings.onChange((changed) => {
    // First: whoever came through a terminal hears why.
    stream.applySettings(changed)
    api.turn(changed.api)
    channels.settingChanged()
    send(IPC.settingsChanged, changed)
  })
  const menu = installMenu({
    developer: developmentUrl !== undefined,
    settings,
    isSecureByHand: () => services.secureInput.state.byHand,
    onCommand: (command) => {
      send(IPC.menuCommand, command)
    },
    onWindowCommand: services.onWindowCommand,
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
  app.on('will-quit', () => {
    api.dispose()
    settingsFile.flush()
    boundsFile.flush()
    channelsFile.flush()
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

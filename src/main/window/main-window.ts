import { app, BrowserWindow, screen } from 'electron'
import { MIN_WINDOW } from '../../renderer/chassis/layout'
import type { JsonFile } from '../files/json-file'
import { ReloadGuard } from './reload-guard'
import { resolveWindowBounds } from './window-bounds'

export interface MainWindowOptions {
  /** Remembers position and size. */
  readonly boundsFile: JsonFile
  readonly preload: string
  /** Never shows the window, and keeps drawing although it is hidden. */
  readonly hidden: boolean
  /** The page has been loaded anew or has crashed: it knows nothing of the shells it had. */
  readonly onPageLost: () => void
}

/** The whole window is the monitor: no frame, transparent where the chassis is not. */
export function createMainWindow({ boundsFile, preload, hidden, onPageLost }: MainWindowOptions): BrowserWindow {
  const window = new BrowserWindow({
    ...resolveWindowBounds(boundsFile.read(), listWorkAreas()),
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    title: 'Retro-Term',
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    webPreferences: {
      preload,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: !hidden,
      spellcheck: false,
    },
  })
  rememberBounds(window, boundsFile)
  recoverPage(window, onPageLost)
  if (!hidden) showWhenAskedFor(window)
  return window
}

function listWorkAreas(): [Electron.Rectangle, ...Electron.Rectangle[]] {
  const primary = screen.getPrimaryDisplay()
  const others = screen.getAllDisplays().filter((display) => display.id !== primary.id)
  return [primary.workArea, ...others.map((display) => display.workArea)]
}

function rememberBounds(window: BrowserWindow, file: JsonFile): void {
  const save = (): void => {
    file.save(window.getNormalBounds())
  }
  window.on('move', save)
  window.on('resize', save)
}

/** At start, when a second launch hands over to this one, and on a click in the Dock. */
function showWhenAskedFor(window: BrowserWindow): void {
  const show = (): void => {
    if (window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.show()
    app.focus({ steal: true })
  }
  window.once('ready-to-show', show)
  app.on('second-instance', show)
  app.on('activate', show)
}

function recoverPage(window: BrowserWindow, onPageLost: () => void): void {
  const guard = new ReloadGuard()
  const { webContents } = window
  webContents.on('did-navigate', onPageLost)
  webContents.on('render-process-gone', (_event, { reason }) => {
    console.error(`The page has ended: ${reason}`)
    onPageLost()
    if (guard.mayReload(performance.now())) webContents.reload()
    else app.quit()
  })
}

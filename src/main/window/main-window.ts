import { app, BrowserWindow, screen } from 'electron'
import type { ChassisForm } from '../../renderer/chassis/layout'
import type { JsonFile } from '../files/json-file'
import { ReloadGuard } from './reload-guard'
import { leastSize, resolveWindowBounds } from './window-bounds'

export interface MainWindowOptions {
  /** Remembers position and size. */
  readonly boundsFile: JsonFile
  readonly preload: string
  /** Of the chassis that the window opens with. */
  readonly form: ChassisForm
  /** Never shows the window, and keeps drawing although it is hidden. */
  readonly hidden: boolean
  /** The page has been loaded anew or has crashed: it knows nothing of the shells it had. */
  readonly onPageLost: () => void
  /** Whether the bounds are for the moment not those the user has given the window. */
  readonly isAway: () => boolean
}

/** The whole window is the monitor: no frame, transparent where the chassis is not. */
export function createMainWindow({ boundsFile, preload, form, hidden, onPageLost, isAway }: MainWindowOptions): BrowserWindow {
  const bounds = resolveWindowBounds(boundsFile.read(), listWorkAreas(), form)
  const least = leastSize(form, workAreaOf(bounds))
  const window = new BrowserWindow({
    ...bounds,
    minWidth: least.width,
    minHeight: least.height,
    title: 'Retro-Term',
    show: false,
    frame: false,
    transparent: true,
    // Its outline comes from the picture (window-shadow.ts), so the monitor itself reaches the border of the window.
    hasShadow: true,
    // Lets the drop-down put it above the top edge of the display.
    enableLargerThanScreen: true,
    webPreferences: {
      preload,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: !hidden,
      spellcheck: false,
    },
  })
  rememberBounds(window, boundsFile, isAway)
  recoverPage(window, onPageLost)
  return window
}

/** All displays, the primary one first. */
export function listDisplays(): [Electron.Display, ...Electron.Display[]] {
  const primary = screen.getPrimaryDisplay()
  return [primary, ...screen.getAllDisplays().filter(({ id }) => id !== primary.id)]
}

/** The display of these bounds without the menu bar and the Dock. */
export const workAreaOf = (bounds: Electron.Rectangle): Electron.Rectangle => screen.getDisplayMatching(bounds).workArea

function listWorkAreas(): [Electron.Rectangle, ...Electron.Rectangle[]] {
  const [primary, ...others] = listDisplays()
  return [primary.workArea, ...others.map(({ workArea }) => workArea)]
}

function rememberBounds(window: BrowserWindow, file: JsonFile, isAway: () => boolean): void {
  const save = (): void => {
    if (!isAway()) file.save(window.getNormalBounds())
  }
  window.on('move', save)
  window.on('resize', save)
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

import { EventEmitter } from 'node:events'
import { IPC } from '@shared/ipc'
import { DEFAULT_SETTINGS } from '@shared/settings'
import type { BrowserWindow } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryClipboard } from './clipboard/clipboard'
import { connectWindow, type WindowServices } from './connect-window'
import { readRunMode } from './run-mode'
import { receiveAppleEvents } from './scripting/apple-events'
import { SettingsStore } from './settings/settings-store'
import { FakeRegistrar } from './shortcuts/fake-registrar'

/** Stands in for macOS and Electron, so that the wiring of a real run can be tried without touching either. */
const mac = vi.hoisted((): Mac => ({ log: [], active: true, busy: 0, listed: 0, app: null, screen: null, shortcuts: null, power: null, answerDialog: null, password: null }))
interface Mac {
  /** What the user would notice. */
  readonly log: string[]
  active: boolean
  /** Milliseconds in which one of the two cores has worked. */
  busy: number
  /** Runs of ps. */
  listed: number
  readonly app: unknown
  readonly screen: unknown
  readonly shortcuts: unknown
  readonly power: unknown
  /** Presses a button of the dialog that is open. */
  answerDialog: ((button: number) => void) | null
  /** The terminal in which a program reads a password. */
  password: string | null
}

vi.mock('electron', () => ({
  get app() { return mac.app },
  get screen() { return mac.screen },
  get globalShortcut() { return mac.shortcuts },
  get powerMonitor() { return mac.power },
  dialog: {
    showMessageBox: (_window: unknown, { detail }: { readonly detail: string }) => {
      mac.log.push(`dialog: ${detail}`)
      return new Promise((resolve) => { mac.answerDialog = (response) => { resolve({ response }) } })
    },
  },
  systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: false }) },
  nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
  shell: { openExternal: () => Promise.reject(new Error('no test opens anything')) },
  Menu: {},
}))
vi.mock('node:os', () => ({
  hostname: () => 'mac.local',
  cpus: () => [{ times: { user: mac.busy, nice: 0, sys: 0, irq: 0, idle: performance.now() * 2 - mac.busy } }],
}))
vi.mock('./secure-input/password-probe', () => ({ createPasswordProbe: () => (terminal: string) => Promise.resolve(terminal === mac.password) }))
vi.mock('./system/list-processes', () => ({ listProcesses: () => Promise.resolve([{ pid: ++mac.listed }]) }))

const HOME = { x: 200, y: 150, width: 1000, height: 700 }

class FakeWindow extends EventEmitter {
  readonly webContents = Object.assign(new EventEmitter(), {
    isDestroyed: () => this.destroyed,
    setIgnoreMenuShortcuts: (on: boolean) => { mac.log.push(`ignore menu ${on}`) },
  })
  destroyed = false
  visible = false
  focused = true
  rect = { ...HOME }
  isDestroyed(): boolean { return this.destroyed }
  isVisible(): boolean { return this.visible }
  isFocused(): boolean { return this.focused }
  isMinimized(): boolean { return false }
  inFullScreen = false
  minimum: readonly number[] = []
  isFullScreen(): boolean { return this.inFullScreen }
  isMaximized(): boolean { return false }
  setMinimumSize(width: number, height: number): void { this.minimum = [width, height] }
  getBounds() { return this.rect }
  setBounds(rect: typeof HOME): void {
    this.rect = rect
    this.emit('move')
  }
  setPosition(x: number, y: number): void { this.setBounds({ ...this.rect, x, y }) }
  setOpacity(): void { mac.log.push('opacity') }
  setAlwaysOnTop(): void { /* Tested with the drop-down. */ }
  setVisibleOnAllWorkspaces(): void { /* As above. */ }
  setFullScreenable(): void { /* As above. */ }
  setFullScreen(on: boolean): void { mac.log.push(`full screen ${on}`) }
  minimize(): void { mac.log.push('minimize') }
  setProgressBar(share: number): void { mac.log.push(`bar ${share}`) }
  show(): void {
    if (this.visible) return
    this.visible = true
    this.emit('show')
  }
  hide(): void {
    if (!this.visible) return
    this.visible = false
    this.emit('hide')
  }
  close(): void {
    let isPrevented = false
    this.emit('close', { preventDefault: () => { isPrevented = true } })
    if (isPrevented) return
    this.destroyed = true
    this.emit('closed')
  }
}

describe('connectWindow in a real run', () => {
  let app: EventEmitter
  let screen: EventEmitter
  let shortcuts: FakeRegistrar
  let window: FakeWindow
  let settings: SettingsStore
  let sent: [string, unknown][]
  let services: WindowServices
  let power: EventEmitter
  let jobs: string[]
  let menuChanges: number

  const sentOn = (channel: string): unknown[] => sent.filter(([name]) => name === channel).map(([, payload]) => payload)
  const setActive = (active: boolean): void => {
    if (mac.active === active) return
    mac.active = active
    app.emit(active ? 'did-become-active' : 'did-resign-active')
  }
  const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

  beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(mac, { log: [], active: true, busy: 0, listed: 0, answerDialog: null, password: null })
    app = Object.assign(new EventEmitter(), {
      isPackaged: true,
      name: 'Retro-Term',
      getVersion: () => '5.0.0',
      isActive: () => mac.active,
      focus: () => { setActive(true) },
      hide: () => { setActive(false) },
      setActivationPolicy: () => undefined,
      setSecureKeyboardEntryEnabled: (on: boolean) => { mac.log.push(`secure ${on}`) },
      dock: {
        bounce: () => mac.log.push('bounce'),
        cancelBounce: () => undefined,
        setBadge: (text: string) => { mac.log.push(`badge ${text}`.trim()) },
        hide: () => { mac.log.push('Dock icon away') },
        show: () => {
          mac.log.push('Dock icon back')
          return Promise.resolve()
        },
      },
    })
    const display = { id: 1, bounds: { x: 0, y: 0, width: 1728, height: 1117 }, workArea: { x: 0, y: 38, width: 1728, height: 1010 } }
    screen = Object.assign(new EventEmitter(), {
      getPrimaryDisplay: () => display, getAllDisplays: () => [display], getDisplayMatching: () => display,
      getDisplayNearestPoint: () => display, getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    })
    shortcuts = new FakeRegistrar()
    power = new EventEmitter()
    jobs = []
    menuChanges = 0
    Object.assign(mac, { app, screen, shortcuts, power })
    window = new FakeWindow()
    settings = new SettingsStore({ read: () => DEFAULT_SETTINGS, save: () => undefined })
    sent = []
    services = connectWindow({
      window: window as unknown as BrowserWindow,
      mode: readRunMode({}),
      settings,
      clipboard: createMemoryClipboard(),
      send: (channel, payload) => sent.push([channel, payload]),
      jobs: () => Promise.resolve(jobs),
      terminalOf: (id) => (id === 'gone' ? null : `/dev/${id}`),
      onSecureInput: () => { menuChanges += 1 },
      home: '/Users/me',
      jobOf: () => Promise.resolve(null),
      appleEvents: receiveAppleEvents(null),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the window when the page is ready', () => {
    window.emit('ready-to-show')
    expect(window.visible).toBe(true)
    expect(window.rect).toEqual(HOME)
  })

  it('leaves the monitor where it is when the shortcut was faster than the page', async () => {
    shortcuts.press('Ctrl+Alt+T')
    window.emit('ready-to-show')
    await wait(500)
    expect(services.isAway()).toBe(true)
  })

  it('does nothing any more that a lost page has asked for', async () => {
    window.show()
    setActive(false)
    services.watchProcesses(true)
    services.onCallsWaiting(1)
    await wait(0)
    services.onPageLost()
    expect(mac.log.at(-1)).toBe('badge')
    const { listed } = mac
    await wait(10_000)
    expect(mac.listed).toBe(listed)
  })

  it('LOAD-01 RADAR-04 measures and lists only while the window can be seen', async () => {
    services.watchProcesses(true)
    await wait(5000)
    expect([sentOn(IPC.systemLoad), mac.listed]).toEqual([[], 0])
    window.show()
    mac.busy += 2000
    await wait(2000)
    expect(sentOn(IPC.systemLoad)).toEqual([0.5])
    expect(sentOn(IPC.processes)).not.toEqual([])
    window.hide()
    await wait(0)
    const before = [sent.length, mac.listed]
    mac.busy += 4000
    await wait(10_000)
    expect([sent.length, mac.listed]).toEqual(before)
  })

  it('tells a page that has been loaded anew where the window is and how busy the machine', async () => {
    window.show()
    mac.busy += 2000
    await wait(2000)
    sent.length = 0
    window.webContents.emit('dom-ready')
    expect(sent).toEqual([
      [IPC.windowPlace, { x: expect.any(Number) as number, y: expect.any(Number) as number }], [IPC.windowFullScreen, false], [IPC.systemLoad, 0.5],
    ])
  })

  it('GLASS-02 reports a window that is dragged', () => {
    window.setPosition(0, 0)
    expect(sentOn(IPC.windowPlace)).toEqual([{ x: -1, y: -1 }])
  })

  describe('APP-15 full screen', () => {
    it('is what macOS says, never a window as large as its display', () => {
      window.setBounds({ x: 0, y: 0, width: 1728, height: 1117 })
      expect(sentOn(IPC.windowFullScreen)).toEqual([])
      window.inFullScreen = true
      window.emit('resize')
      window.emit('enter-full-screen')
      expect(sentOn(IPC.windowFullScreen)).toEqual([true])
      window.emit('leave-full-screen')
      expect(sentOn(IPC.windowFullScreen)).toEqual([true, false])
    })

    it('APP-14 takes the housing off only when the window has its own bounds again', async () => {
      window.inFullScreen = true
      window.setBounds({ x: 0, y: 0, width: 1728, height: 1117 })
      settings.set({ compact: true })
      expect(window.rect).toMatchObject({ width: 1728, height: 1117 })
      window.rect = { ...HOME }
      window.emit('leave-full-screen')
      window.inFullScreen = false
      await wait(0)
      expect(window.rect).toEqual({ x: 246, y: 233, width: 907, height: 526 })
    })
  })

  it('APP-14 CHASSIS-09 fits the window to its chassis', () => {
    settings.set({ compact: true })
    expect(window.rect).toEqual({ x: 246, y: 233, width: 907, height: 526 })
    expect(window.minimum).toEqual([709, 457])
    settings.set({ compact: false })
    expect(window.rect).toEqual(HOME)
    settings.set({ chassisSize: 1.5 })
    expect(window.minimum).toEqual([909, 777])
    expect(window.rect).toEqual({ ...HOME, height: 777 })
  })

  it('CALL-05 calls from the Dock only while another app is in front, and only if that is wanted', () => {
    services.onCallsWaiting(1)
    expect(mac.log).toEqual([])
    setActive(false)
    services.onCallsWaiting(2)
    expect(mac.log).toEqual(['badge 1', 'badge 2', 'bounce'])
    settings.set({ callDock: false })
    expect(mac.log.slice(3)).toEqual(['badge'])
  })

  it('TERM-15 shows progress on the Dock only while another app is in front, and only if that is wanted', () => {
    services.onDockProgress(30)
    expect(mac.log).toEqual([])
    setActive(false)
    services.onDockProgress('unknown')
    services.onDockProgress(50)
    settings.set({ callDock: false })
    expect(mac.log).toEqual(['bar 0.3', 'bar 2', 'bar 0.5', 'bar -1'])
  })

  it('TERM-15 a lost page has no progress any more, nor has a closed window', async () => {
    setActive(false)
    services.onDockProgress(30)
    services.onPageLost()
    expect(mac.log).toEqual(['bar 0.3', 'bar -1'])
    window.close()
    await wait(500)
    expect(window.isDestroyed()).toBe(true)
    services.onDockProgress(40)
    expect(mac.log).toHaveLength(2)
  })

  describe('KEYS-09 recording a shortcut', () => {
    it.each([
      ['the page says so', () => { services.captureShortcut(false) }],
      ['the window loses the focus', () => { window.emit('blur') }],
      ['the page is gone', () => { services.onPageLost() }],
    ])('makes menu and global shortcut deaf until %s', (_when, end) => {
      services.captureShortcut(true)
      expect(mac.log).toEqual(['ignore menu true'])
      expect(shortcuts.registered).toEqual([])
      end()
      expect(mac.log).toEqual(['ignore menu true', 'ignore menu false'])
      expect(shortcuts.registered).toEqual(['Ctrl+Alt+T'])
    })

    it('does not start in a window without the focus', () => {
      window.focused = false
      services.captureShortcut(true)
      expect(mac.log).toEqual([])
      expect(shortcuts.registered).toEqual(['Ctrl+Alt+T'])
    })
  })

  it('DROP-05 KEYS-08 a new shortcut works at once, and one that is taken is reported and tried again', () => {
    expect(services.dropDownState()).toBe('ready')
    shortcuts.taken.add('Cmd+Alt+G')
    settings.set({ shortcuts: { 'drop-down': 'Cmd+Alt+G' } })
    expect(shortcuts.registered).toEqual([])
    expect(sentOn(IPC.dropDownChanged)).toEqual(['ready', 'taken'])
    shortcuts.taken.clear()
    setActive(false)
    setActive(true)
    expect(shortcuts.registered).toEqual(['Cmd+Alt+G'])
    expect(services.dropDownState()).toBe('ready')
  })

  describe('DROP the monitor from anywhere', () => {
    const lower = async (): Promise<void> => {
      window.show()
      setActive(false)
      shortcuts.press('Ctrl+Alt+T')
      await wait(500)
    }

    it('DROP-01 DROP-02 comes over another app, and its place there is not remembered', async () => {
      const remembered: unknown[] = []
      window.on('move', () => { if (!services.isAway()) remembered.push(window.rect) })
      await lower()
      expect(window.rect).toEqual({ ...HOME, x: 364, y: 38 })
      expect(mac.active).toBe(true)
      expect(services.isAway()).toBe(true)
      shortcuts.press('Ctrl+Alt+T')
      await wait(500)
      expect(window.visible).toBe(false)
      expect(mac.active).toBe(false)
      expect(remembered).toEqual([HOME])
      await wait(2000)
      expect(mac.log).toEqual(['Dock icon away', 'Dock icon back'])
    })

    it('DROP-04 leaves with the focus, unless turned off', async () => {
      await lower()
      settings.set({ dropDownHides: false })
      setActive(false)
      await wait(500)
      expect(window.visible).toBe(true)
      setActive(true)
      settings.set({ dropDownHides: true })
      setActive(false)
      await wait(500)
      expect(window.visible).toBe(false)
    })

    it.each(['activate', 'second-instance'])('DROP-02 a click in the Dock or a second start (%s) shows the ordinary window', async (event) => {
      await lower()
      app.emit(event)
      expect(window.rect).toEqual(HOME)
      expect(window.visible).toBe(true)
      expect(services.isAway()).toBe(false)
    })

    it('only goes up when it is to be minimised, and is not minimised or made full-screen on its way', async () => {
      await lower()
      services.onWindowCommand('full-screen')
      expect(services.isAway()).toBe(true)
      services.onWindowCommand('minimize')
      await wait(50)
      services.onWindowCommand('full-screen')
      services.onWindowCommand('minimize')
      await wait(500)
      expect(window.visible).toBe(false)
      expect(mac.log.filter((entry) => !entry.startsWith('Dock'))).toEqual([])
      services.onWindowCommand('minimize')
      services.onWindowCommand('full-screen')
      expect(mac.log.slice(-2)).toEqual(['minimize', 'full screen true'])
    })
  })

  describe('APP-11 closing with something running', () => {
    beforeEach(() => { jobs = ['sleep'] })

    it('asks, stays on Cancel and closes on Close', async () => {
      window.show()
      services.onWindowCommand('close')
      await wait(0)
      expect(mac.log).toEqual(['dialog: sleep is still running and ends with it.'])
      mac.answerDialog?.(1)
      await wait(0)
      expect(window.destroyed).toBe(false)
      services.onWindowCommand('close')
      await wait(0)
      mac.answerDialog?.(0)
      await wait(0)
      expect(window.destroyed).toBe(true)
    })

    it('DROP-04 keeps the monitor down while the question is open, wherever the user looks for the answer', async () => {
      window.show()
      setActive(false)
      shortcuts.press('Ctrl+Alt+T')
      await wait(500)
      window.close()
      await wait(0)
      setActive(false)
      await wait(1000)
      expect(window.visible).toBe(true)
      mac.answerDialog?.(1)
      await wait(0)
      setActive(true)
      setActive(false)
      await wait(500)
      expect(window.visible).toBe(false)
    })

    it('DROP-02 shows a monitor that has gone up before it asks', async () => {
      window.show()
      setActive(false)
      shortcuts.press('Ctrl+Alt+T')
      await wait(500)
      shortcuts.press('Ctrl+Alt+T')
      await wait(500)
      expect(window.visible).toBe(false)
      window.close()
      await wait(0)
      expect(window.visible).toBe(true)
      expect(mac.log.at(-1)).toMatch(/^dialog/)
    })

    it('lets macOS shut down', () => {
      window.show()
      power.emit('shutdown')
      window.close()
      expect(window.destroyed).toBe(true)
    })
  })

  describe('SEC-01 secure keyboard entry', () => {
    const secure = (): string[] => mac.log.filter((entry) => entry.startsWith('secure'))
    const readPassword = async (): Promise<void> => {
      window.show()
      window.emit('focus')
      services.secureInput.show('ttys001')
      mac.password = '/dev/ttys001'
      services.secureInput.touched('ttys001')
      await wait(500)
    }

    it('is on while a password is read in the channel shown, and tells the page and the menu', async () => {
      await readPassword()
      expect(secure()).toEqual(['secure true'])
      mac.password = null
      services.secureInput.touched('ttys001')
      await wait(500)
      expect(secure()).toEqual(['secure true', 'secure false'])
      expect(sentOn(IPC.secureInputChanged)).toEqual([{ on: true, byHand: false }, { on: false, byHand: false }])
      expect(menuChanges).toBe(2)
    })

    it.each([
      ['the window loses the keyboard', () => { window.emit('blur') }],
      // The window stays the main one, so only the page hears of it.
      ['a panel of another program takes the keyboard', () => {
        window.focused = false
        window.webContents.emit('blur')
      }],
      ['another app is in front', () => { setActive(false) }],
      ['the window is hidden', () => { window.hide() }],
      ['the window is minimised', () => { window.emit('minimize') }],
      ['the page is loaded anew or has crashed', () => { services.onPageLost() }],
      ['the shell has ended', () => { services.secureInput.gone('ttys001') }],
      ['the window is closed', () => { window.close() }],
      ['the app quits without closing it', () => { app.emit('will-quit') }],
      ['the setting is turned off', () => { settings.set({ secureInput: false }) }],
    ])('goes off at once when %s', async (_when, happen) => {
      await readPassword()
      happen()
      await wait(0)
      expect(secure()).toEqual(['secure true', 'secure false'])
      await wait(5000)
      expect(secure()).toEqual(['secure true', 'secure false'])
    })

    it('comes back with the keyboard', async () => {
      await readPassword()
      window.emit('blur')
      setActive(false)
      window.focused = false
      setActive(true)
      await wait(500)
      expect(secure()).toEqual(['secure true', 'secure false'])
      window.emit('focus')
      await wait(500)
      expect(secure()).toEqual(['secure true', 'secure false'])
      window.focused = true
      window.webContents.emit('focus')
      await wait(500)
      expect(secure()).toEqual(['secure true', 'secure false', 'secure true'])
    })

    it('is off in a window that has not had the keyboard yet', async () => {
      window.focused = false
      const other = new FakeWindow()
      other.focused = false
      const hidden = connectWindow({
        window: other as unknown as BrowserWindow, mode: readRunMode({}), settings, clipboard: createMemoryClipboard(),
        send: () => undefined, jobs: () => Promise.resolve([]), terminalOf: () => null, onSecureInput: () => undefined, home: '/Users/me', jobOf: () => Promise.resolve(null), appleEvents: receiveAppleEvents(null),
      })
      expect(hidden.secureInput.toggle()).toEqual({ on: false, byHand: true })
      await wait(500)
      expect(secure()).toEqual([])
    })
  })

  it('lets go of everything with the window, whatever still happens until the app has quit', async () => {
    window.show()
    services.watchProcesses(true)
    services.captureShortcut(true)
    window.close()
    await wait(0)
    sent.length = 0
    mac.log.length = 0
    expect(shortcuts.registered).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    expect(power.listenerCount('shutdown')).toBe(0)
    for (const event of ['did-resign-active', 'did-become-active', 'activate', 'second-instance']) app.emit(event)
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) screen.emit(event)
    services.onWindowCommand('drop-down')
    await wait(5000)
    expect([sent, mac.log, shortcuts.registered]).toEqual([[], [], []])
  })
})

describe('connectWindow in an automated run', () => {
  it('SEC-04 never gets the switch of macOS, whatever happens', async () => {
    vi.useFakeTimers()
    const real = vi.fn()
    const display = { id: 1, bounds: { x: 0, y: 0, width: 1728, height: 1117 }, workArea: { x: 0, y: 38, width: 1728, height: 1010 } }
    const app = Object.assign(new EventEmitter(), { name: 'Retro-Term', getVersion: () => '5.0.0', isActive: () => true, setSecureKeyboardEntryEnabled: real })
    const screen = Object.assign(new EventEmitter(), { getPrimaryDisplay: () => display, getAllDisplays: () => [display], getDisplayMatching: () => display })
    Object.assign(mac, { app, screen, shortcuts: null, power: new EventEmitter(), log: [], password: '/dev/ttys001' })
    const window = new FakeWindow()
    window.focused = false
    try {
      const { secureInput } = connectWindow({
        window: window as unknown as BrowserWindow,
        mode: readRunMode({ RETRO_TERM_E2E: '1' }),
        settings: new SettingsStore({ read: () => DEFAULT_SETTINGS, save: () => undefined }),
        clipboard: createMemoryClipboard(),
        send: () => undefined, jobs: () => Promise.resolve([]), terminalOf: () => '/dev/ttys001', onSecureInput: () => undefined, home: '/Users/me', jobOf: () => Promise.resolve(null), appleEvents: receiveAppleEvents(null),
      })
      const double = globalThis.retroTermMain?.secureInput
      // A hidden window never has the keyboard, so a test counts as if it had.
      secureInput.show('one')
      await vi.advanceTimersByTimeAsync(500)
      expect(double?.isOn).toBe(true)
      secureInput.toggle()
      for (const event of ['blur', 'focus', 'hide', 'focus', 'minimize', 'focus']) window.emit(event)
      for (const event of ['did-resign-active', 'did-become-active']) app.emit(event)
      expect(double?.isOn).toBe(true)
      window.close()
      app.emit('will-quit')
      expect(double?.isOn).toBe(false)
      expect(real).not.toHaveBeenCalled()
    } finally {
      globalThis.retroTermMain = undefined
      vi.useRealTimers()
    }
  })
})

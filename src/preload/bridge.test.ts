import { IPC } from '@shared/ipc'
import { describe, expect, it } from 'vitest'
import { createBridge, type RendererIpc } from './bridge'

const FILE = { path: '/tmp/a.png', offset: 0, size: 0, kind: 'file', isRaw: false } as const

function setup() {
  const calls: unknown[][] = []
  const listeners = new Map<string, Set<(event: unknown, ...args: unknown[]) => void>>()
  const ipc: RendererIpc = {
    invoke: (...args) => {
      calls.push(['invoke', ...args])
      return Promise.resolve('answer')
    },
    send: (...args) => {
      calls.push(['send', ...args])
    },
    on: (channel, listener) => {
      listeners.set(channel, (listeners.get(channel) ?? new Set()).add(listener))
    },
    removeListener: (channel, listener) => {
      listeners.get(channel)?.delete(listener)
    },
  }
  const emit = (channel: string, payload?: unknown): void => {
    for (const listener of listeners.get(channel) ?? []) listener({ sender: 'ipcRenderer' }, payload)
  }
  return { bridge: createBridge(ipc, { getPathForFile: (file) => `/tmp/${file.name}` }), calls, emit }
}

describe('createBridge', () => {
  it('asks main and returns its answer', async () => {
    const { bridge, calls } = setup()
    expect(await bridge.app.info()).toBe('answer')
    await bridge.pty.spawn({ cols: 80, rows: 24 })
    await bridge.settings.get()
    await bridge.settings.set({ glow: 1 })
    await bridge.clipboard.readText()
    await bridge.clipboard.writeText('x')
    await bridge.pty.job('one')
    await bridge.channels.restored()
    await bridge.shells.list()
    await bridge.links.open('https://example.com')
    await bridge.files.readPicture(FILE)
    await bridge.remote.trusted()
    expect(calls).toEqual([
      ['invoke', IPC.appInfo],
      ['invoke', IPC.ptySpawn, { cols: 80, rows: 24 }],
      ['invoke', IPC.settingsGet],
      ['invoke', IPC.settingsSet, { glow: 1 }],
      ['invoke', IPC.clipboardRead],
      ['invoke', IPC.clipboardWrite, 'x'],
      ['invoke', IPC.ptyJob, 'one'],
      ['invoke', IPC.channelsRestored],
      ['invoke', IPC.shells],
      ['invoke', IPC.linkOpen, 'https://example.com'],
      ['invoke', IPC.pictureRead, FILE],
      ['invoke', IPC.remoteTrusted],
    ])
  })

  it('sends without waiting', () => {
    const { bridge, calls } = setup()
    bridge.pty.write('one', 'ls\r')
    bridge.pty.resize('one', 80, 24)
    bridge.pty.ack('one', 3)
    bridge.pty.rest('one', true)
    bridge.channels.remember({ open: [], shown: 1 })
    bridge.window.command('close')
    bridge.window.drawn()
    bridge.menu.popUp({ hasSelection: true, link: null })
    bridge.api.answer({ ticket: 1, result: null })
    bridge.api.notify({ client: 2, event: { name: 'shown', shown: true } })
    bridge.remote.answer(3, 'once')
    bridge.remote.takeBack('one')
    bridge.remote.forget(2)
    bridge.remote.forget('all')
    bridge.remote.part('one', '0123456789abcdef', 'seen')
    expect(calls).toEqual([
      ['send', IPC.ptyWrite, 'one', 'ls\r'],
      ['send', IPC.ptyResize, 'one', 80, 24],
      ['send', IPC.ptyAck, 'one', 3],
      ['send', IPC.ptyRest, 'one', true],
      ['send', IPC.channelsOpen, { open: [], shown: 1 }],
      ['send', IPC.windowCommand, 'close'],
      ['send', IPC.windowDrawn],
      ['send', IPC.menuPopUp, { hasSelection: true, link: null }],
      ['send', IPC.apiAnswer, { ticket: 1, result: null }],
      ['send', IPC.apiNotice, { client: 2, event: { name: 'shown', shown: true } }],
      ['send', IPC.remoteAnswer, 3, 'once'],
      ['send', IPC.remoteTakeBack, 'one'],
      ['send', IPC.remoteForget, 2],
      ['send', IPC.remoteForget, 'all'],
      ['send', IPC.remotePart, 'one', '0123456789abcdef', 'seen'],
    ])
  })

  it('APP-16 passes on that the menu is gone', () => {
    const { bridge, emit } = setup()
    const heard: unknown[][] = []
    bridge.menu.onClosed((...args: unknown[]) => { heard.push(args) })
    emit(IPC.menuClosed, null)
    expect(heard).toEqual([[]])
  })

  it('INPUT-12 knows where a dropped file lies', () => {
    expect(setup().bridge.files.pathOf(new File([], 'a b.txt'))).toBe('/tmp/a b.txt')
  })

  it('NFR-06 hands listeners the payload only, never the Electron event', () => {
    const { bridge, emit } = setup()
    const heard: unknown[][] = []
    const listen = (...args: unknown[]): void => {
      heard.push(args)
    }
    bridge.pty.onData(listen)
    bridge.pty.onExit(listen)
    bridge.settings.onChange(listen)
    bridge.menu.onCommand(listen)
    bridge.window.onLowered(listen)
    bridge.secureInput.onChange(listen)
    emit(IPC.ptyData, { id: 'one', data: 'x' })
    emit(IPC.ptyExit, { id: 'one', exitCode: 0 })
    emit(IPC.settingsChanged, { glow: 1 })
    emit(IPC.menuCommand, 'copy')
    emit(IPC.windowLowered)
    emit(IPC.secureInputChanged, { on: true, byHand: false })
    expect(heard).toEqual([[{ id: 'one', data: 'x' }], [{ id: 'one', exitCode: 0 }], [{ glow: 1 }], ['copy'], [], [{ on: true, byHand: false }]])
  })

  it('stops after unsubscribing, and only for that listener', () => {
    const { bridge, emit } = setup()
    const heard: string[] = []
    const stop = bridge.menu.onCommand(() => heard.push('first'))
    bridge.menu.onCommand(() => heard.push('second'))
    stop()
    emit(IPC.menuCommand, 'copy')
    expect(heard).toEqual(['second'])
  })

  it('V2 sends what main is to do for the calls, the radar and the settings', async () => {
    const { bridge, calls } = setup()
    bridge.app.setCallsWaiting(2)
    bridge.app.setDockProgress(30)
    bridge.system.watchProcesses(true)
    bridge.shortcuts.capture(true)
    await bridge.shortcuts.dropDownState()
    bridge.pty.kill('one')
    expect(calls).toEqual([
      ['send', IPC.callsWaiting, 2],
      ['send', IPC.dockProgress, 30],
      ['send', IPC.watchProcesses, true],
      ['send', IPC.captureShortcut, true],
      ['invoke', IPC.dropDownState],
      ['send', IPC.ptyKill, 'one'],
    ])
  })

  it('SEC-01 SEC-03 tells which shell is shown and asks for secure input', async () => {
    const { bridge, calls } = setup()
    bridge.secureInput.show('one')
    bridge.secureInput.show(null)
    await bridge.secureInput.toggle()
    expect(calls).toEqual([['send', IPC.secureInputShow, 'one'], ['send', IPC.secureInputShow, null], ['invoke', IPC.secureInputToggle]])
  })

  it('SCRIPT-01 hands on what a script wants, also when the page is not there yet, and answers', async () => {
    const { bridge, emit, calls } = setup()
    const heard: unknown[] = []
    const request = { ticket: 1, deed: { kind: 'list' } }
    emit(IPC.scriptRequest, request)
    bridge.script.onRequest((next) => { heard.push(next) })
    await Promise.resolve()
    expect(heard).toEqual([request])
    bridge.script.answer({ ticket: 1, channels: [] })
    expect(calls).toEqual([['send', IPC.scriptAnswer, { ticket: 1, channels: [] }]])
  })

  it.each([
    ['LOAD-01 the load', IPC.systemLoad, 0.4, 0.9, 'onLoad'],
    ['GLASS-02 the place of the window', IPC.windowPlace, { x: 0, y: 1 }, { x: 1, y: 1 }, 'onPlace'],
    ['APP-15 full screen', IPC.windowFullScreen, true, false, 'onFullScreen'],
  ] as const)('%s reaches a page that asks for it later than main has told it', async (_name, channel, early, late, method) => {
    const { bridge, emit } = setup()
    const heard: unknown[] = []
    const listen = (value: unknown): void => { heard.push(value) }
    const subscribe = (): (() => void) => (method === 'onLoad' ? bridge.system.onLoad(listen) : bridge.window[method](listen))
    emit(channel, 'older')
    emit(channel, early)
    subscribe()
    expect(heard).toEqual([])
    await Promise.resolve()
    expect(heard).toEqual([early])
    emit(channel, late)
    expect(heard).toEqual([early, late])
    subscribe()()
    await Promise.resolve()
    expect(heard).toEqual([early, late])
  })

  it('does not repeat an old value to a listener that has heard a newer one', async () => {
    const { bridge, emit } = setup()
    const heard: number[] = []
    emit(IPC.systemLoad, 0.1)
    bridge.system.onLoad((load) => heard.push(load))
    emit(IPC.systemLoad, 0.2)
    await Promise.resolve()
    expect(heard).toEqual([0.2])
  })
})

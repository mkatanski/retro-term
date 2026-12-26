import { IPC, type AppInfo } from '@shared/ipc'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryClipboard } from '../clipboard/clipboard'
import { SettingsStore } from '../settings/settings-store'
import { registerIpc, type IpcEndpoint } from './register-ipc'

type Listener = (event: string, ...args: unknown[]) => unknown

const INFO: AppInfo = { e2e: true, version: '1.0.0', skipBoot: true, simulateNoGpu: false, electron: '45', chrome: '156' }

describe('registerIpc', () => {
  const calls: unknown[][] = []
  const handlers = new Map<string, Listener>()
  const listeners = new Map<string, Listener>()
  const endpoint: IpcEndpoint<string> = {
    handle: (channel, listener) => handlers.set(channel, listener),
    on: (channel, listener) => listeners.set(channel, listener),
  }
  const invokeAs = (event: string, channel: string, ...args: unknown[]): Promise<unknown> =>
    new Promise((resolve) => {
      resolve(handlers.get(channel)?.(event, ...args))
    })
  const invoke = (channel: string, ...args: unknown[]): Promise<unknown> => invokeAs('trusted', channel, ...args)
  const send = (channel: string, ...args: unknown[]): unknown => listeners.get(channel)?.('trusted', ...args)
  const warn = vi.spyOn(console, 'warn')

  beforeEach(() => {
    calls.length = 0
    warn.mockReset().mockImplementation(() => undefined)
    registerIpc(endpoint, (event) => event === 'trusted', {
      info: INFO,
      ptys: {
        spawn: (size) => {
          calls.push(['spawn', size])
          return { id: 'one', pid: 1, shell: 'zsh', integrated: true, host: 'mac.local' }
        },
        write: (...args) => calls.push(['write', ...args]),
        resize: (...args) => calls.push(['resize', ...args]),
        ack: (...args) => calls.push(['ack', ...args]),
        kill: (...args) => calls.push(['kill', ...args]),
        job: (id) => Promise.resolve(id === 'one' ? 'sleep' : null),
      },
      settings: new SettingsStore({ read: () => undefined, save: () => undefined }),
      clipboard: createMemoryClipboard(),
      onWindowCommand: (command) => calls.push(['window', command]),
      onCallsWaiting: (count) => calls.push(['calls', count]),
      watchProcesses: (on) => calls.push(['watch', on]),
      captureShortcut: (on) => calls.push(['capture', on]),
      dropDownState: () => 'taken',
      listShells: () => ({ system: '/bin/zsh', shells: [] }),
      openLink: (target) => {
        calls.push(['open', target])
        return Promise.resolve('opened')
      },
      popUpMenu: (context) => calls.push(['menu', context]),
      onWindowDrawn: () => calls.push(['drawn']),
      api: { answer: (answer) => calls.push(['answer', answer]), notify: (notice) => calls.push(['notify', notice]) },
    })
  })
  afterEach(() => {
    warn.mockReset()
  })

  it('answers questions about the app', async () => {
    expect(await invoke(IPC.appInfo)).toEqual(INFO)
  })

  it('starts and drives shells', async () => {
    expect(await invoke(IPC.ptySpawn, { cols: 80, rows: 24 })).toEqual({ id: 'one', pid: 1, shell: 'zsh', integrated: true, host: 'mac.local' })
    send(IPC.ptyWrite, 'one', 'ls\r')
    send(IPC.ptyResize, 'one', 100, 30)
    send(IPC.ptyAck, 'one', 5)
    send(IPC.ptyKill, 'one')
    expect(calls).toEqual([
      ['spawn', { cols: 80, rows: 24 }],
      ['write', 'one', 'ls\r'],
      ['resize', 'one', 100, 30],
      ['ack', 'one', 5],
      ['kill', 'one'],
    ])
  })

  it('SHELL-09 starts a shell in a folder, and in none when that is no path', async () => {
    await invoke(IPC.ptySpawn, { cols: 80, rows: 24, cwd: '/tmp/x' })
    await invoke(IPC.ptySpawn, { cols: 80, rows: 24, cwd: 'x' })
    expect(calls).toEqual([['spawn', { cols: 80, rows: 24, cwd: '/tmp/x' }], ['spawn', { cols: 80, rows: 24 }]])
  })

  it('answers questions about shells and links', async () => {
    expect(await invoke(IPC.ptyJob, 'one')).toBe('sleep')
    expect(await invoke(IPC.ptyJob, 7)).toBeNull()
    expect(await invoke(IPC.shells)).toEqual({ system: '/bin/zsh', shells: [] })
    expect(await invoke(IPC.linkOpen, 'https://example.com')).toBe('opened')
    expect(await invoke(IPC.linkOpen, 'x'.repeat(5000))).toBe('refused')
    expect(calls).toEqual([['open', 'https://example.com']])
  })

  it('NFR-06 passes on what the page tells about menus, drawing and programs, and drops the malformed', () => {
    send(IPC.menuPopUp, { hasSelection: false, link: 'https://example.com', extra: 1 })
    send(IPC.menuPopUp, { hasSelection: 1 })
    send(IPC.windowDrawn)
    send(IPC.apiAnswer, { ticket: 3, result: null })
    send(IPC.apiAnswer, { ticket: 4, refusal: 'no' })
    send(IPC.apiAnswer, { ticket: -1, result: null })
    send(IPC.apiAnswer, { ticket: 5, result: 'text' })
    send(IPC.apiNotice, { client: 1, event: { name: 'idle', idle: true } })
    send(IPC.apiNotice, { client: 1 })
    expect(calls).toEqual([
      ['menu', { hasSelection: false, link: 'https://example.com' }],
      ['drawn'],
      ['answer', { ticket: 3, result: null }],
      ['answer', { ticket: 4, refusal: 'no' }],
      ['notify', { client: 1, event: { name: 'idle', idle: true } }],
    ])
    expect(warn).toHaveBeenCalledTimes(4)
  })

  it('reads and changes settings, correcting bad values', async () => {
    expect(await invoke(IPC.settingsGet)).toEqual(DEFAULT_SETTINGS)
    expect(await invoke(IPC.settingsSet, { glow: 7, phosphor: 'pink' })).toEqual({ ...DEFAULT_SETTINGS, glow: 1 })
    expect(await invoke(IPC.settingsSet, 'junk')).toEqual({ ...DEFAULT_SETTINGS, glow: 1 })
  })

  it('reads and writes the clipboard', async () => {
    await invoke(IPC.clipboardWrite, 'copied')
    expect(await invoke(IPC.clipboardRead)).toBe('copied')
  })

  it('passes calls, the process watch and shortcut recording on', async () => {
    send(IPC.callsWaiting, 2)
    send(IPC.watchProcesses, true)
    send(IPC.captureShortcut, false)
    expect(calls).toEqual([['calls', 2], ['watch', true], ['capture', false]])
    expect(await invoke(IPC.dropDownState)).toBe('taken')
  })

  it('passes window commands on', () => {
    send(IPC.windowCommand, 'minimize')
    expect(calls).toEqual([['window', 'minimize']])
  })

  it('NFR-06 rejects malformed requests', async () => {
    await expect(invoke(IPC.ptySpawn, { cols: 0, rows: 24 })).rejects.toThrow('pty:spawn')
    await expect(invoke(IPC.clipboardWrite, { text: 'x' })).rejects.toThrow('clipboard:write')
    expect(calls).toEqual([])
  })

  it.each([
    [IPC.ptyWrite, ['one', 5]],
    [IPC.ptyWrite, [null, 'x']],
    [IPC.ptyResize, ['one', 0, 24]],
    [IPC.ptyResize, ['one', 80]],
    [IPC.ptyAck, ['one', -5]],
    [IPC.ptyAck, ['one', '5']],
    [IPC.windowCommand, ['explode']],
    [IPC.ptyKill, [7]],
    [IPC.callsWaiting, [9]],
    [IPC.callsWaiting, [-1]],
    [IPC.watchProcesses, ['yes']],
    [IPC.captureShortcut, []],
  ])('NFR-06 drops a malformed %s message', (channel, args) => {
    send(channel, ...args)
    expect(calls).toEqual([])
    expect(warn).toHaveBeenCalledOnce()
  })

  it('NFR-06 listens to nobody but the page of the app', async () => {
    for (const channel of handlers.keys()) {
      await expect(invokeAs('stranger', channel, { cols: 80, rows: 24 }), channel).rejects.toThrow(channel)
    }
    for (const listener of listeners.values()) listener('stranger', 'one', 'x', 'y')
    listeners.get(IPC.windowCommand)?.('stranger', 'close')
    expect(calls).toEqual([])
  })

  it('covers every channel that starts in the renderer', () => {
    const fromMain: string[] = [
      IPC.ptyData, IPC.ptyExit, IPC.settingsChanged, IPC.menuCommand,
      IPC.windowPlace, IPC.windowLowered, IPC.windowFullScreen, IPC.systemLoad, IPC.processes, IPC.dropDownChanged,
      IPC.apiRequest, IPC.apiGone,
    ]
    expect([...handlers.keys(), ...listeners.keys()].sort()).toEqual(Object.values(IPC).filter((channel) => !fromMain.includes(channel)).sort())
  })
})

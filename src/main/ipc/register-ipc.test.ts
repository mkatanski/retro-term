import { IPC, type AppInfo } from '@shared/ipc'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryClipboard } from '../clipboard/clipboard'
import { SettingsStore } from '../settings/settings-store'
import { registerIpc, type IpcEndpoint } from './register-ipc'

type Listener = (event: string, ...args: unknown[]) => unknown

const INFO: AppInfo = { e2e: true, version: '1.0.0', skipBoot: true, simulateNoGpu: false, electron: '45', chrome: '156', scripting: true, sharedMemory: true }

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
        open: (size) => {
          calls.push(['spawn', size])
          return Promise.resolve({ id: 'one', pid: 1, shell: 'zsh', integrated: true, host: 'mac.local' })
        },
        write: (...args) => calls.push(['write', ...args]),
        resize: (...args) => calls.push(['resize', ...args]),
        ack: (...args) => calls.push(['ack', ...args]),
        kill: (...args) => calls.push(['kill', ...args]),
        job: (id) => Promise.resolve(id === 'one' ? 'sleep' : null),
        rest: (...args) => calls.push(['rest', ...args]),
      },
      channels: {
        restored: () => ({ open: [1, 3], shown: 3 }),
        remember: (channels) => calls.push(['remember', channels]),
      },
      settings: new SettingsStore({ read: () => undefined, save: () => undefined }),
      clipboard: createMemoryClipboard(),
      onWindowCommand: (command) => calls.push(['window', command]),
      onCallsWaiting: (count) => calls.push(['calls', count]),
      onDockProgress: (progress) => calls.push(['progress', progress]),
      onScriptAnswer: (answer) => calls.push(['script answer', answer]),
      watchProcesses: (on) => calls.push(['watch', on]),
      captureShortcut: (on) => calls.push(['capture', on]),
      dropDownState: () => 'taken',
      listShells: () => ({ system: '/bin/zsh', shells: [] }),
      openLink: (target) => {
        calls.push(['open', target])
        return Promise.resolve('opened')
      },
      readPicture: (request) => {
        calls.push(['picture', request])
        return Promise.resolve(new Uint8Array([1]))
      },
      popUpMenu: (context) => calls.push(['menu', context]),
      onWindowDrawn: () => calls.push(['drawn']),
      secureInput: {
        show: (id) => calls.push(['shown', id]),
        touched: (id) => calls.push(['touched', id]),
        toggle: () => ({ on: true, byHand: true }),
      },
      trusted: { list: [{ id: 1, name: 'ada@harbour.example', since: '2026-12-28' }], forget: (server) => calls.push(['forget', server]) },
      stream: {
        hear: (session, heard) => { calls.push(['hear', session, heard]); return Promise.resolve() },
        answer: (question, verdict) => calls.push(['verdict', question, verdict]),
        takeBack: (session) => calls.push(['take back', session]),
        typed: (session, data) => calls.push(['typed', session, data]),
        found: (session, marks, state) => calls.push(['found', session, marks, state]),
      },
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
      ['typed', 'one', 'ls\r'],
      ['write', 'one', 'ls\r'],
      ['touched', 'one'],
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

  it('CHAN-10 passes on that a shell rests, and that it does not any more', () => {
    send(IPC.ptyRest, 'one', true)
    send(IPC.ptyRest, 'one', false)
    expect(calls).toEqual([['rest', 'one', true], ['rest', 'one', false]])
  })

  it('APP-17 tells which channels come back, and hears of those that are open', async () => {
    expect(await invoke(IPC.channelsRestored)).toEqual({ open: [1, 3], shown: 3 })
    const channels = { open: [{ number: 2, id: 'one', folder: '/tmp' }], shown: 2 }
    send(IPC.channelsOpen, channels)
    expect(calls).toEqual([['remember', channels]])
  })

  it('answers questions about shells and links', async () => {
    expect(await invoke(IPC.ptyJob, 'one')).toBe('sleep')
    expect(await invoke(IPC.ptyJob, 7)).toBeNull()
    expect(await invoke(IPC.shells)).toEqual({ system: '/bin/zsh', shells: [] })
    expect(await invoke(IPC.linkOpen, 'https://example.com')).toBe('opened')
    expect(await invoke(IPC.linkOpen, 'x'.repeat(5000))).toBe('refused')
    expect(calls).toEqual([['open', 'https://example.com']])
  })

  it('IMG-11 reads the file of a picture, and nothing for a malformed request', async () => {
    const request = { path: '/tmp/a.png', offset: 0, size: 5, kind: 'temporary', isRaw: false }
    expect(await invoke(IPC.pictureRead, { ...request, extra: 1 })).toEqual(new Uint8Array([1]))
    for (const change of [{ path: 'a.png' }, { path: '/a\0b' }, { path: `/${'a'.repeat(5_000)}` }, { offset: -1 }, { size: 1.5 }, { size: '5' }, { kind: 'pipe' }, { kind: undefined }, { isRaw: undefined }]) {
      expect(await invoke(IPC.pictureRead, { ...request, ...change })).toBeNull()
    }
    expect(await invoke(IPC.pictureRead)).toBeNull()
    expect(calls).toEqual([['picture', request]])
    await expect(invokeAs('stranger', IPC.pictureRead, request)).rejects.toThrow('unknown sender')
  })

  it('IMG-12 the name of shared memory need not look like a path, and nothing else may be one', async () => {
    const request = { path: 'icat-1', offset: 0, size: 5, kind: 'memory', isRaw: true }
    expect(await invoke(IPC.pictureRead, request)).toEqual(new Uint8Array([1]))
    for (const change of [{ path: '' }, { path: 7 }, { path: 'a'.repeat(500) }, { kind: 'file' }]) expect(await invoke(IPC.pictureRead, { ...request, ...change })).toBeNull()
    expect(calls).toEqual([['picture', request]])
  })

  it('REMOTE-01 passes on what programs say through their terminal, and drops the malformed', async () => {
    const secret = '0123456789abcdef0123456789abcdef'
    const heard = [
      { kind: 'hello', version: 1, seal: secret, isTmux: true }, { kind: 'open', secret, key: secret, text: '{}' }, { kind: 'call', secret, number: 1, text: '{}' },
      { kind: 'here', secret, number: 0, typed: { keys: 0, orders: 0, receipt: null } }, { kind: 'here', secret, number: 2, typed: { keys: 1, orders: 0, receipt: '0a1b2c3d' } }, { kind: 'bye', secret }, { kind: 'long', secret }, { kind: 'gap', secret },
      { kind: 'dropped', secret, ids: [1, 'a', null] }, { kind: 'ended' }, { kind: 'reset' },
    ]
    for (const message of heard) await invoke(IPC.remoteHear, 'one', message)
    expect(calls.splice(0)).toEqual(heard.map((message) => ['hear', 'one', message]))
    const malformed = [null, { kind: 'fly', secret }, { kind: 'hello' }, { kind: 'hello', version: 1, seal: 'x', isTmux: true }, { kind: 'here', secret: 'x' }, { kind: 'here', secret }, { kind: 'here', secret, number: 1, typed: { keys: -1, orders: 0, receipt: null } }, { kind: 'here', secret, number: 1, typed: { keys: 1, orders: 0, receipt: 'x' } }, { kind: 'here', secret, number: 1, typed: null }, { kind: 'call', secret },
      { kind: 'call', secret, number: 1, text: 'x'.repeat(300_000) }, { kind: 'call', secret, number: -1, text: '{}' }, { kind: 'open', secret, text: '{}' }, { kind: 'dropped', secret, ids: [{}] }]
    for (const message of malformed) await invoke(IPC.remoteHear, 'one', message)
    await invoke(IPC.remoteHear, 7, { kind: 'reset' })
    send(IPC.remoteAnswer, 3, 'once')
    send(IPC.remoteAnswer, 4, 'always')
    send(IPC.remoteAnswer, 3, 'ever')
    send(IPC.remoteAnswer, -1, 'no')
    send(IPC.remoteTakeBack, 'one')
    send(IPC.remoteTakeBack, null)
    expect(calls).toEqual([['verdict', 3, 'once'], ['verdict', 4, 'always'], ['take back', 'one']])
  })

  it('REMOTE-43 tells where a part of a channel is, and what is typed before it is typed, and drops the malformed', () => {
    const marks = '0123456789abcdef'
    send(IPC.remotePart, 'one', marks, 'active')
    for (const [session, code, state] of [['one', marks, 'here'], ['one', 'x', 'gone'], [7, marks, 'gone'], ['one', marks]]) send(IPC.remotePart, session, code, state)
    send(IPC.ptyWrite, 'one', 'a')
    expect(calls.map(([name]) => name)).toEqual(['found', 'typed', 'write', 'touched'])
    expect(calls[0]).toEqual(['found', 'one', marks, 'active'])
  })

  it('REMOTE-25 tells who is trusted, takes one or all off, and nothing that the page says puts one there', async () => {
    expect(await invoke(IPC.remoteTrusted)).toEqual([{ id: 1, name: 'ada@harbour.example', since: '2026-12-28' }])
    send(IPC.remoteForget, 1)
    send(IPC.remoteForget, 'all')
    for (const malformed of [-1, 1.5, '1', null, undefined, { user: 'ada', address: 'harbour.example', port: 22 }]) send(IPC.remoteForget, malformed)
    expect(calls).toEqual([['forget', 1], ['forget', 'all']])
    expect(warn).toHaveBeenCalledTimes(6)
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

  it('TERM-15 passes progress on', () => {
    for (const progress of [0, 100, 'unknown', null]) send(IPC.dockProgress, progress)
    expect(calls).toEqual([['progress', 0], ['progress', 100], ['progress', 'unknown'], ['progress', null]])
  })

  it('SEC-01 SEC-03 passes on which shell is shown and that the user wants secure input', async () => {
    send(IPC.secureInputShow, 'one')
    send(IPC.secureInputShow, null)
    expect(calls).toEqual([['shown', 'one'], ['shown', null]])
    expect(await invoke(IPC.secureInputToggle)).toEqual({ on: true, byHand: true })
  })

  it('SCRIPT-01 passes on what the page answers a script, and nothing that a script must not learn', () => {
    const channel = { number: 1, id: 'one', title: 'zsh', folder: null, isWorking: false, isShown: true }
    send(IPC.scriptAnswer, { ticket: 3, channels: [{ ...channel, text: 'secret' }] })
    expect(calls).toEqual([['script answer', { ticket: 3, channels: [channel] }]])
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
    [IPC.secureInputShow, []],
    [IPC.secureInputShow, [7]],
    [IPC.ptyRest, ['one']],
    [IPC.ptyRest, [7, true]],
    [IPC.channelsOpen, [{ open: 'all', shown: 1 }]],
    [IPC.callsWaiting, [9]],
    [IPC.callsWaiting, [-1]],
    [IPC.dockProgress, [101]],
    [IPC.dockProgress, [0.5]],
    [IPC.dockProgress, ['half']],
    [IPC.dockProgress, []],
    [IPC.watchProcesses, ['yes']],
    [IPC.captureShortcut, []],
    [IPC.scriptAnswer, [{ ticket: 1, channels: [{}] }]],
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
      IPC.ptyData, IPC.ptyExit, IPC.settingsChanged, IPC.menuCommand, IPC.menuClosed,
      IPC.windowPlace, IPC.windowLowered, IPC.windowFullScreen, IPC.systemLoad, IPC.processes, IPC.dropDownChanged, IPC.secureInputChanged,
      IPC.apiRequest, IPC.apiGone, IPC.scriptRequest, IPC.remoteQuestion, IPC.remoteWithdrawn, IPC.remoteLights,
      IPC.remoteBegun, IPC.remoteTrustedChanged, IPC.remoteWatch,
    ]
    expect([...handlers.keys(), ...listeners.keys()].sort()).toEqual(Object.values(IPC).filter((channel) => !fromMain.includes(channel)).sort())
  })
})

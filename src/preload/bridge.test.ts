import { IPC } from '@shared/ipc'
import { describe, expect, it } from 'vitest'
import { createBridge, type RendererIpc } from './bridge'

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
  const emit = (channel: string, payload: unknown): void => {
    for (const listener of listeners.get(channel) ?? []) listener({ sender: 'ipcRenderer' }, payload)
  }
  return { bridge: createBridge(ipc), calls, emit }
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
    expect(calls).toEqual([
      ['invoke', IPC.appInfo],
      ['invoke', IPC.ptySpawn, { cols: 80, rows: 24 }],
      ['invoke', IPC.settingsGet],
      ['invoke', IPC.settingsSet, { glow: 1 }],
      ['invoke', IPC.clipboardRead],
      ['invoke', IPC.clipboardWrite, 'x'],
    ])
  })

  it('sends without waiting', () => {
    const { bridge, calls } = setup()
    bridge.pty.write('one', 'ls\r')
    bridge.pty.resize('one', 80, 24)
    bridge.pty.ack('one', 3)
    bridge.window.command('close')
    expect(calls).toEqual([
      ['send', IPC.ptyWrite, 'one', 'ls\r'],
      ['send', IPC.ptyResize, 'one', 80, 24],
      ['send', IPC.ptyAck, 'one', 3],
      ['send', IPC.windowCommand, 'close'],
    ])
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
    emit(IPC.ptyData, { id: 'one', data: 'x' })
    emit(IPC.ptyExit, { id: 'one', exitCode: 0 })
    emit(IPC.settingsChanged, { glow: 1 })
    emit(IPC.menuCommand, 'copy')
    expect(heard).toEqual([[{ id: 'one', data: 'x' }], [{ id: 'one', exitCode: 0 }], [{ glow: 1 }], ['copy']])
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
})

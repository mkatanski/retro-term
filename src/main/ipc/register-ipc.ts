import { IPC, type AppInfo, type DropDownState, type WindowCommand } from '@shared/ipc'
import type { TextClipboard } from '../clipboard/clipboard'
import type { PtyManager } from '../pty/pty-manager'
import type { SettingsStore } from '../settings/settings-store'
import { isCallCount, isCharCount, isId, isText, parseSpawnOptions, parseWindowCommand } from './validate'

/** The part of `ipcMain` this app uses. */
export interface IpcEndpoint<Event> {
  handle(channel: string, listener: (event: Event, ...args: unknown[]) => unknown): void
  on(channel: string, listener: (event: Event, ...args: unknown[]) => void): void
}

export interface IpcServices {
  readonly info: AppInfo
  readonly ptys: Pick<PtyManager, 'spawn' | 'write' | 'resize' | 'ack' | 'kill'>
  readonly settings: Pick<SettingsStore, 'get' | 'set'>
  readonly clipboard: TextClipboard
  readonly onWindowCommand: (command: WindowCommand) => void
  /** How many channels are calling. */
  readonly onCallsWaiting: (count: number) => void
  readonly watchProcesses: (on: boolean) => void
  /** The page records a shortcut: nothing else may react to the keyboard meanwhile. */
  readonly captureShortcut: (on: boolean) => void
  readonly dropDownState: () => DropDownState
}

/**
 * Connects the renderer's requests to the services. The renderer shows whatever programs print, so it is
 * not trusted: every sender and every argument is checked. Bad requests fail, bad messages are dropped.
 */
export function registerIpc<Event>(ipc: IpcEndpoint<Event>, isTrusted: (event: Event) => boolean, services: IpcServices): void {
  const { info, ptys, settings, clipboard, onWindowCommand, onCallsWaiting, watchProcesses, captureShortcut, dropDownState } = services

  const answer = (channel: string, run: (argument: unknown) => unknown): void => {
    ipc.handle(channel, (event, argument) => {
      if (!isTrusted(event)) throw new Error(`${channel}: unknown sender`)
      return run(argument)
    })
  }
  /** `run` returns false when it does not accept the arguments. */
  const receive = (channel: string, run: (...args: unknown[]) => boolean): void => {
    ipc.on(channel, (event, ...args) => {
      if (!isTrusted(event)) console.warn(`${channel}: unknown sender`)
      else if (!run(...args)) console.warn(`${channel}: malformed message`)
    })
  }

  answer(IPC.appInfo, () => info)
  answer(IPC.ptySpawn, (options) => {
    const size = parseSpawnOptions(options)
    if (size === null) throw new TypeError(`${IPC.ptySpawn}: malformed size`)
    return ptys.spawn(size)
  })
  answer(IPC.dropDownState, () => dropDownState())
  answer(IPC.settingsGet, () => settings.get())
  answer(IPC.settingsSet, (patch) => settings.set(patch))
  answer(IPC.clipboardRead, () => clipboard.readText())
  answer(IPC.clipboardWrite, (text) => {
    if (!isText(text)) throw new TypeError(`${IPC.clipboardWrite}: not a text`)
    return clipboard.writeText(text)
  })

  receive(IPC.ptyWrite, (id, data) => {
    if (!isId(id) || !isText(data)) return false
    ptys.write(id, data)
    return true
  })
  receive(IPC.ptyResize, (id, cols, rows) => {
    const size = parseSpawnOptions({ cols, rows })
    if (!isId(id) || size === null) return false
    ptys.resize(id, size.cols, size.rows)
    return true
  })
  receive(IPC.ptyAck, (id, chars) => {
    if (!isId(id) || !isCharCount(chars)) return false
    ptys.ack(id, chars)
    return true
  })
  receive(IPC.ptyKill, (id) => {
    if (!isId(id)) return false
    ptys.kill(id)
    return true
  })
  receive(IPC.callsWaiting, (count) => {
    if (!isCallCount(count)) return false
    onCallsWaiting(count)
    return true
  })
  for (const [channel, run] of [[IPC.watchProcesses, watchProcesses], [IPC.captureShortcut, captureShortcut]] as const) {
    receive(channel, (on) => {
      if (typeof on !== 'boolean') return false
      run(on)
      return true
    })
  }
  receive(IPC.windowCommand, (value) => {
    const command = parseWindowCommand(value)
    if (command === null) return false
    onWindowCommand(command)
    return true
  })
}

import type { ApiAnswer, ApiNotice } from '@shared/api'
import { IPC, type AppInfo, type DockProgress, type DropDownState, type LinkOutcome, type OpenChannels, type PopUpContext, type RestoredChannels, type ShellList, type WindowCommand } from '@shared/ipc'
import type { ScriptAnswer } from '@shared/scripting'
import type { StreamDesk } from '../api/stream-desk'
import type { TextClipboard } from '../clipboard/clipboard'
import type { PtyManager } from '../pty/pty-manager'
import type { ReadPictureFile } from '../pictures/read-picture-file'
import { parseScriptAnswer } from '../scripting/parse-answer'
import type { TrustedServers } from '../servers'
import type { SecureInput } from '../secure-input/secure-input'
import type { SettingsStore } from '../settings/settings-store'
import {
  isCallCount, isCharCount, isDockProgress, isId, isLink, isText, parseApiAnswer, parseApiNotice, parseOpenChannels, parsePictureRequest, parsePopUp, parseSize, parseSpawnOptions,
  parseForgotten, parsePartFound, parseStreamHeard, parseVerdict, parseWindowCommand,
} from './validate'

/** The part of `ipcMain` this app uses. */
export interface IpcEndpoint<Event> {
  handle(channel: string, listener: (event: Event, ...args: unknown[]) => unknown): void
  on(channel: string, listener: (event: Event, ...args: unknown[]) => void): void
}

export interface IpcServices {
  readonly info: AppInfo
  readonly ptys: Pick<PtyManager, 'open' | 'write' | 'resize' | 'ack' | 'kill' | 'job' | 'rest'>
  /** Those that come back after a restart (APP-17). */
  readonly channels: { readonly restored: () => RestoredChannels | null; readonly remember: (channels: OpenChannels) => void }
  readonly settings: Pick<SettingsStore, 'get' | 'set'>
  readonly clipboard: TextClipboard
  readonly onWindowCommand: (command: WindowCommand) => void
  /** How many channels are calling. */
  readonly onCallsWaiting: (count: number) => void
  /** How far the program in the channel shown is. */
  readonly onDockProgress: (progress: DockProgress) => void
  readonly watchProcesses: (on: boolean) => void
  /** The page records a shortcut: nothing else may react to the keyboard meanwhile. */
  readonly captureShortcut: (on: boolean) => void
  readonly dropDownState: () => DropDownState
  readonly listShells: () => ShellList
  readonly openLink: (target: string) => Promise<LinkOutcome>
  readonly readPicture: ReadPictureFile
  readonly popUpMenu: (context: PopUpContext) => void
  /** The page has drawn the monitor in another size. */
  readonly onWindowDrawn: () => void
  readonly secureInput: Pick<SecureInput, 'show' | 'touched' | 'toggle'>
  readonly api: { readonly answer: (answer: ApiAnswer) => void; readonly notify: (notice: ApiNotice) => void }
  readonly stream: Pick<StreamDesk, 'hear' | 'answer' | 'takeBack' | 'typed' | 'found'>
  /** The page may see who is trusted and take one off. Putting one there is not for it to say. */
  readonly trusted: Pick<TrustedServers, 'list' | 'forget'>
  readonly onScriptAnswer: (answer: ScriptAnswer) => void
}

/**
 * Connects the renderer's requests to the services. The renderer shows whatever programs print, so it is
 * not trusted: every sender and every argument is checked. Bad requests fail, bad messages are dropped.
 */
export function registerIpc<Event>(ipc: IpcEndpoint<Event>, isTrusted: (event: Event) => boolean, services: IpcServices): void {
  const { info, ptys, channels, settings, clipboard, onWindowCommand, onCallsWaiting, watchProcesses, captureShortcut, dropDownState, secureInput, api, stream } = services

  const answer = (channel: string, run: (...args: unknown[]) => unknown): void => {
    ipc.handle(channel, (event, ...args) => {
      if (!isTrusted(event)) throw new Error(`${channel}: unknown sender`)
      return run(...args)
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
    return ptys.open(size)
  })
  answer(IPC.ptyJob, (id) => (isId(id) ? ptys.job(id) : null))
  answer(IPC.channelsRestored, () => channels.restored())
  answer(IPC.shells, () => services.listShells())
  answer(IPC.linkOpen, (target) => (isLink(target) ? services.openLink(target) : 'refused'))
  answer(IPC.pictureRead, (value) => {
    const request = parsePictureRequest(value)
    return request === null ? null : services.readPicture(request)
  })
  answer(IPC.remoteHear, (session, value) => {
    const heard = parseStreamHeard(value)
    // Whatever it was, the text goes on.
    return isId(session) && heard !== null ? stream.hear(session, heard) : undefined
  })
  answer(IPC.remoteTrusted, () => services.trusted.list)
  answer(IPC.dropDownState, () => dropDownState())
  answer(IPC.secureInputToggle, () => secureInput.toggle())
  answer(IPC.settingsGet, () => settings.get())
  answer(IPC.settingsSet, (patch) => settings.set(patch))
  answer(IPC.clipboardRead, () => clipboard.readText())
  answer(IPC.clipboardWrite, (text) => {
    if (!isText(text)) throw new TypeError(`${IPC.clipboardWrite}: not a text`)
    return clipboard.writeText(text)
  })

  receive(IPC.ptyWrite, (id, data) => {
    if (!isId(id) || !isText(data)) return false
    // First: what we say to a program from now on comes behind it.
    stream.typed(id, data)
    ptys.write(id, data)
    secureInput.touched(id)
    return true
  })
  receive(IPC.ptyResize, (id, cols, rows) => {
    const size = parseSize({ cols, rows })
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
  receive(IPC.secureInputShow, (id) => {
    if (id !== null && !isId(id)) return false
    secureInput.show(id)
    return true
  })
  receive(IPC.ptyRest, (id, on) => {
    if (!isId(id) || typeof on !== 'boolean') return false
    ptys.rest(id, on)
    return true
  })
  receive(IPC.callsWaiting, (count) => {
    if (!isCallCount(count)) return false
    onCallsWaiting(count)
    return true
  })
  receive(IPC.dockProgress, (progress) => {
    if (!isDockProgress(progress)) return false
    services.onDockProgress(progress)
    return true
  })
  for (const [channel, run] of [[IPC.watchProcesses, watchProcesses], [IPC.captureShortcut, captureShortcut]] as const) {
    receive(channel, (on) => {
      if (typeof on !== 'boolean') return false
      run(on)
      return true
    })
  }
  /** A message whose only argument is read by `parse`, which answers null when it is malformed. */
  const deliver = <T>(channel: string, parse: (value: unknown) => T | null, run: (value: T) => void): void => {
    receive(channel, (value) => {
      const parsed = parse(value)
      if (parsed === null) return false
      run(parsed)
      return true
    })
  }
  deliver(IPC.channelsOpen, parseOpenChannels, channels.remember)
  deliver(IPC.menuPopUp, parsePopUp, services.popUpMenu)
  deliver(IPC.apiAnswer, parseApiAnswer, api.answer)
  deliver(IPC.apiNotice, parseApiNotice, api.notify)
  deliver(IPC.scriptAnswer, parseScriptAnswer, services.onScriptAnswer)
  deliver(IPC.remoteForget, parseForgotten, (server) => { services.trusted.forget(server) })
  receive(IPC.remoteAnswer, (question, value) => {
    const verdict = parseVerdict(value)
    if (!isCharCount(question) || verdict === null) return false
    stream.answer(question, verdict)
    return true
  })
  receive(IPC.remoteTakeBack, (session) => {
    if (!isId(session)) return false
    stream.takeBack(session)
    return true
  })
  receive(IPC.remotePart, (session, marks, state) => {
    const part = parsePartFound(marks, state)
    if (!isId(session) || part === null) return false
    stream.found(session, part.marks, part.state)
    return true
  })
  receive(IPC.windowDrawn, () => {
    services.onWindowDrawn()
    return true
  })
  receive(IPC.windowCommand, (value) => {
    const command = parseWindowCommand(value)
    if (command === null) return false
    onWindowCommand(command)
    return true
  })
}

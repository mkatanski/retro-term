import { isMenuCommand } from '@shared/commands'
import { IPC, type WindowCommand } from '@shared/ipc'
import type { ScriptAnswer } from '@shared/scripting'
import { createPromptProbe } from '../pty/at-prompt'
import type { SettingsStore } from '../settings/settings-store'
import { createStartCheck } from '../shell/start-check'
import type { AppleEvents } from './apple-events'
import { createPageLine } from './page-line'
import { createScriptDesk, type ScriptDeskOptions } from './script-desk'
import { createTurns } from './turns'

export interface ConnectScriptingOptions extends Pick<ScriptDeskOptions, 'about' | 'home' | 'jobOf'> {
  readonly events: AppleEvents
  /** The device of the shell with this id; null when it does not run any more. */
  readonly terminalOf: (id: string) => string | null
  readonly settings: Pick<SettingsStore, 'get'>
  readonly send: (channel: string, payload: unknown) => void
  readonly onWindowCommand: (command: WindowCommand) => void
}

export interface Scripting {
  /** Whether a script can reach the app at all. */
  readonly isThere: boolean
  readonly answer: (answer: ScriptAnswer) => void
  readonly pageReady: () => void
  readonly pageLost: () => void
}

/** Connects scripts of the user (SCRIPT-01 to 04) with the page, which has the channels. */
export function connectScripting({ events, settings, about, home, jobOf, terminalOf, send, onWindowCommand }: ConnectScriptingOptions): Scripting {
  const later = (run: () => void, seconds: number): (() => void) => {
    const timer = setTimeout(run, seconds * 1_000)
    return () => { clearTimeout(timer) }
  }
  const canStart = createStartCheck()
  const waitsIn = createPromptProbe()
  const line = createPageLine({ send: (request) => { send(IPC.scriptRequest, request) }, later })
  events.serve(createScriptDesk({
    isOn: () => settings.get().scripting,
    about,
    home,
    buttons: () => settings.get().buttons,
    ask: line.ask,
    jobOf,
    isAtPrompt: (id) => {
      const terminal = terminalOf(id)
      // Without a shell nothing is at work.
      return terminal === null ? Promise.resolve(true) : waitsIn(terminal)
    },
    isFolder: (path) => canStart('folder', path),
    press: (command) => {
      if (isMenuCommand(command)) send(IPC.menuCommand, command)
      else onWindowCommand(command)
    },
    turns: createTurns({ now: () => performance.now() / 1_000, later }),
  }))
  return { isThere: events.isThere, answer: line.answer, pageReady: line.ready, pageLost: line.lost }
}

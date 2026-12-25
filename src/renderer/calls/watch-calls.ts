import type { Settings } from '@shared/settings'
import type { TerminalSession } from '../terminal'
import { createCallRules, isNotification, NOTIFICATION_OSC } from './call-rules'

export interface CallWatchOptions {
  readonly session: Pick<TerminalSession, 'engine' | 'onInput' | 'onBell' | 'onTitle' | 'onCommandStart' | 'onCommandFinished'>
  /** Seconds. */
  readonly now: () => number
  readonly settings: () => Pick<Settings, 'callAfter' | 'callPrograms'>
  /** Whether the user can see this terminal right now. */
  readonly isSeen: () => boolean
  /** Something is ready or waits for an answer. */
  readonly onCall: () => void
}

export interface CallWatch {
  dispose(): void
}

/** Watches what the programs of one terminal do, and calls when that is worth the user's attention (4.17). */
export function watchCalls({ session, now, settings, isSeen, onCall }: CallWatchOptions): CallWatch {
  const { parser, buffer } = session.engine
  const rules = createCallRules()

  const callForProgram = (): void => {
    if (settings().callPrograms) onCall()
  }

  const stops: readonly (() => void)[] = [
    session.onInput((data) => { rules.typed(now(), data) }),
    session.onCommandStart(() => { rules.commandStarted(now()) }),
    session.onCommandFinished(() => {
      if (rules.commandFinished(now(), settings().callAfter)) onCall()
    }),
    session.onTitle((title) => {
      if (rules.titled(now(), title)) callForProgram()
    }),
    session.onBell(() => {
      if (!isSeen()) callForProgram()
    }),
  ]
  const hooks = [
    buffer.onBufferChange(({ type }) => { rules.screenSwitched(now(), type === 'alternate') }),
    parser.registerOscHandler(133, (data) => {
      if (data === 'A' || data.startsWith('A;')) rules.prompted(now())
      // The session follows these marks, too.
      return false
    }),
    ...NOTIFICATION_OSC.map((number) => parser.registerOscHandler(number, (data) => {
      if (isNotification(number, data)) callForProgram()
      return true
    })),
  ]

  return {
    dispose() {
      for (const stop of stops) stop()
      for (const hook of hooks) hook.dispose()
    },
  }
}

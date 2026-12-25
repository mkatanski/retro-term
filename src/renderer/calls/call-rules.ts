import { isTyped } from '@shared/is-typed'

/** What ends within this many seconds of the user's own key was ended by the user, who need not be called. */
const OWN_DOING_SECONDS = 1
/** A command cannot be over this soon: the shell has told its start only at its end, as bash before 4.4 does. */
const TOLD_LATE_SECONDS = 0.05

export type TitleStatus = 'busy' | 'idle'

/**
 * How Claude Code marks its title, read from the source of 2.1.334: ◐ and ◑ in turn while it works, ✳ while it rests
 * or waits for an answer, then a space and the text. Its earlier versions, like many programs, turn dots of braille,
 * and others turn all four half circles. Any other title says nothing, so a mark that changes some day only means
 * fewer calls. Inside tmux Claude Code never shows that it is busy.
 */
const TITLE_MARK = /^(?:([\u25d0-\u25d3\u2800-\u28ff])|\u2733[\ufe0e\ufe0f]?)(?: |$)/

export function titleStatus(title: string): TitleStatus | null {
  const mark = TITLE_MARK.exec(title)
  if (mark === null) return null
  return mark[1] === undefined ? 'idle' : 'busy'
}

/** The OSC numbers by which programs ask for a notification: iTerm2's, kitty's and urxvt's. */
export const NOTIFICATION_OSC = [9, 99, 777] as const
export type NotificationOsc = (typeof NOTIFICATION_OSC)[number]

/** ConEmu's own commands under the same number, 1 to 12: progress (4), working directory (9) and so on. */
const CONEMU_COMMAND = /^(?:[1-9]|1[0-2])(?:;|$)/
/** `key=value` pairs before the text. No honest ones are longer. */
const LONGEST_METADATA = 1024
/** Parts of kitty's protocol that show nothing: closing, asking what is supported, asking what is still open. */
const SILENT_PARTS: readonly string[] = ['close', '?', 'alive']

function isKittyNotification(data: string): boolean {
  const end = data.slice(0, LONGEST_METADATA).indexOf(';')
  if (end < 0) return false
  const metadata = new Map(data.slice(0, end).split(':').map((pair) => [pair.slice(0, 1), pair.slice(2)] as const))
  // d=0 announces more parts; the notification is there with the last one.
  return metadata.get('d') !== '0' && !SILENT_PARTS.includes(metadata.get('p') ?? 'title')
}

/** Whether a sequence notifies the user. What it says does not matter and is never kept (CALL-06). */
export function isNotification(number: NotificationOsc, data: string): boolean {
  switch (number) {
    case 9: return data !== '' && !CONEMU_COMMAND.test(data)
    case 99: return isKittyNotification(data)
    case 777: return data === 'notify' || data.startsWith('notify;')
  }
}

/** Follows one terminal and tells what is worth a call. Times are seconds on one clock. */
export interface CallRules {
  /** Something goes to the shell; what the user did not type is ignored. */
  typed(t: number, data: string): void
  /** The shell shows its prompt. */
  prompted(t: number): void
  commandStarted(t: number): void
  /** True when its end is worth a call. `callAfter` in seconds, 0 for never. */
  commandFinished(t: number, callAfter: number): boolean
  /** To the alternate screen, where full-screen programs live, or back. */
  screenSwitched(t: number, alternate: boolean): void
  /** True when the program has just become ready for the user. */
  titled(t: number, title: string): boolean
}

export function createCallRules(): CallRules {
  let typedAt = Number.NEGATIVE_INFINITY
  /** When a command can have started at the earliest: at the prompt, or once Enter was pressed there. */
  let readyAt = 0
  let entered = false
  let startedAt = 0
  let alternate = false
  /** The shell prompts in the alternate screen: the program that switched to it died there, or its connection did. */
  let isLeftBehind = false
  let leftAlternateAt = Number.NEGATIVE_INFINITY
  let status: TitleStatus | null = null

  const isOwnDoing = (t: number): boolean => t - typedAt < OWN_DOING_SECONDS

  return {
    typed(t, data) {
      if (!isTyped(data)) return
      typedAt = t
      if (entered || !/[\r\n]/.test(data)) return
      entered = true
      readyAt = t
    },
    prompted(t) {
      entered = false
      readyAt = t
      isLeftBehind = alternate
    },
    commandStarted(t) {
      startedAt = t
      status = null
    },
    commandFinished(t, callAfter) {
      status = null
      if (callAfter <= 0 || (alternate && !isLeftBehind) || isOwnDoing(t)) return false
      const since = t - startedAt < TOLD_LATE_SECONDS ? readyAt : startedAt
      // Time in a full-screen program is the user's own: what counts is what ran after it.
      return t - Math.max(since, leftAlternateAt) >= callAfter
    },
    screenSwitched(t, isAlternate) {
      if (alternate && !isAlternate) leftAlternateAt = t
      alternate = isAlternate
    },
    titled(t, title) {
      const wasBusy = status === 'busy'
      status = titleStatus(title)
      return wasBusy && status === 'idle' && !isOwnDoing(t)
    },
  }
}

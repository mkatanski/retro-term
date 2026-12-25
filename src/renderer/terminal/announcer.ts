import { isTyped } from '@shared/is-typed'
import { FinishedLines, type FinishedText } from './finished-lines'
import type { TerminalSession } from './terminal-session'

/** Tells a screen reader what programs print (A11Y-05). */
export interface Announcer {
  /** From now on this is the terminal to listen to. What it has printed so far is not repeated. */
  attach(session: Pick<TerminalSession, 'engine' | 'onInput'>): void
  /** Says what is new; seconds. Returns when to be called again, output or not. */
  update(time: number): number
}

const SHORTEST_PAUSE = 0.25
const LONGEST_PAUSE = 10
/** Characters a second of a fast voice. Messages that come faster would only queue up. */
const READING_SPEED = 25
/** Messages left in the page. A reader has long heard the others. */
const MOST_MESSAGES = 4

function wording({ lines, count, isExact, last }: FinishedText): readonly string[] {
  return lines ?? [`${isExact ? '' : 'More than '}${count} lines of output, the last: ${last}`]
}

/** `element` is the live region. */
export function createAnnouncer(element: HTMLElement): Announcer {
  let heard: Pick<TerminalSession, 'engine' | 'onInput'> | null = null
  let finished: FinishedLines | null = null
  let stopListening = (): void => undefined
  let earliest = -Infinity
  /** When the reader will be done with the last message. */
  let quietAt = -Infinity

  const say = (lines: readonly string[]): void => {
    const { ownerDocument: document } = element
    const message = document.createElement('div')
    message.append(...lines.map((text) => Object.assign(document.createElement('div'), { textContent: text })))
    element.replaceChildren(...[...element.children].slice(1 - MOST_MESSAGES), message)
  }

  return {
    attach(session) {
      if (session === heard) return
      heard = session
      finished?.dispose()
      stopListening()
      finished = new FinishedLines(session)
      // A key makes every screen reader fall silent.
      stopListening = session.onInput((data) => { if (isTyped(data)) quietAt = -Infinity })
      quietAt = -Infinity
    },
    update(time) {
      if (finished === null) return Infinity
      finished.collect()
      if (finished.isEmpty) return Infinity
      const next = Math.max(earliest, quietAt)
      if (time < next) return next
      const text = finished.take()
      if (text === null) return Infinity
      const lines = wording(text)
      say(lines)
      const length = lines.reduce((total, line) => total + line.length, 0)
      earliest = time + SHORTEST_PAUSE
      quietAt = time + Math.min(LONGEST_PAUSE, length / READING_SPEED)
      return Infinity
    },
  }
}

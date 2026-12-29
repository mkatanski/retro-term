import type { RemoteQuestion, RemoteVerdict } from '@shared/api'

/** On the tube without an answer for this long is a no. */
export const LONGEST_SECONDS = 30
/** Whoever was about to press a key for something else must not have said yes. */
const READ_SECONDS = 0.5
/** From one line to the next, so that nothing flashes (NFR-08). */
const PAUSE_SECONDS = 1

export interface QuestionsOptions {
  readonly onAnswer: (question: number, verdict: RemoteVerdict) => void
  /** A question waits in the channel of this shell, where it cannot be seen now. */
  readonly onCall: (session: string) => void
}

export interface QuestionPlace {
  /** The shell of the channel shown; null while it has none. */
  readonly session: string | null
  /** Nothing else has the tube, nor lies over the terminal. */
  readonly isFree: boolean
}

/** The one on the tube. */
export interface ShownQuestion {
  readonly question: RemoteQuestion
  /** It has been there long enough to be read. Before that no answer counts. */
  readonly isReady: boolean
}

/** Who asks for the monitor, and which of them the user sees (REMOTE-14, REMOTE-15). */
export interface Questions {
  asked(question: RemoteQuestion): void
  /** Nobody waits for the answer any more. */
  withdrawn(number: number): void
  /** Call once a frame. */
  look(t: number, place: QuestionPlace): ShownQuestion | null
  /** Of the user, to the one on the tube. */
  readonly answer: (verdict: RemoteVerdict) => void
  readonly nextChange: (t: number) => number
}

interface Waiting {
  readonly question: RemoteQuestion
  /** Seconds on the tube, without the present time. */
  seen: number
  hasCalled: boolean
}

export function createQuestions({ onAnswer, onCall }: QuestionsOptions): Questions {
  let waiting: readonly Waiting[] = []
  let shown: { readonly one: Waiting; readonly since: number; isReady: boolean } | null = null
  /** When the last line went; the one that waits comes a second later. */
  let endedAt = Number.NEGATIVE_INFINITY
  let isPausing = false
  let lastLook = 0

  const hide = (t: number): void => {
    if (shown === null) return
    shown.one.seen += t - shown.since
    shown = null
    endedAt = t
  }

  const finish = (one: Waiting, t: number): void => {
    if (shown?.one === one) hide(t)
    waiting = waiting.filter((other) => other !== one)
  }

  const secondsOf = (t: number): number => (shown === null ? 0 : shown.one.seen + t - shown.since)

  return {
    asked(question) {
      waiting = [...waiting, { question, seen: 0, hasCalled: false }]
    },
    withdrawn(number) {
      const one = waiting.find(({ question }) => question.number === number)
      if (one !== undefined) finish(one, lastLook)
    },
    look(t, { session, isFree }) {
      lastLook = t
      const next = shown?.one.question.session === session ? shown.one : waiting.find(({ question }) => question.session === session)
      if (shown !== null && (!isFree || shown.one !== next)) hide(t)
      if (shown !== null && secondsOf(t) >= LONGEST_SECONDS) {
        const { one } = shown
        finish(one, t)
        onAnswer(one.question.number, 'no')
      }
      const canShow = isFree && next !== undefined && waiting.includes(next)
      isPausing = shown === null && canShow && t < endedAt + PAUSE_SECONDS
      if (shown === null && canShow && !isPausing) shown = { one: next, since: t, isReady: false }
      for (const one of waiting) {
        if (one.hasCalled || (isFree && one.question.session === session)) continue
        one.hasCalled = true
        onCall(one.question.session)
      }
      if (shown === null) return null
      shown.isReady = t >= shown.since + READ_SECONDS
      return { question: shown.one.question, isReady: shown.isReady }
    },
    answer(verdict) {
      if (shown?.isReady !== true) return
      const { one } = shown
      finish(one, lastLook)
      onAnswer(one.question.number, verdict)
    },
    nextChange(t) {
      if (shown !== null) return shown.isReady ? t + LONGEST_SECONDS - secondsOf(t) : shown.since + READ_SECONDS
      return isPausing ? endedAt + PAUSE_SECONDS : Number.POSITIVE_INFINITY
    },
  }
}

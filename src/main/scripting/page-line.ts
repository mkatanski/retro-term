import type { PageChannel, ScriptAnswer, ScriptDeed, ScriptRequest } from '@shared/scripting'
import { ScriptError } from './script-error'

/** Seconds until the page is given up, its start included. AppleScript itself waits two minutes. */
export const PATIENCE = 20

export interface PageLineOptions {
  readonly send: (request: ScriptRequest) => void
  /** Returns how to call it off. */
  readonly later: (run: () => void, seconds: number) => () => void
}

/** Asks the page, which has the channels. */
export interface PageLine {
  /** The channels as they are after the deed. */
  readonly ask: (deed: ScriptDeed) => Promise<readonly PageChannel[]>
  readonly answer: (answer: ScriptAnswer) => void
  /** There is a page to ask. Until then questions wait. */
  readonly ready: () => void
  /** It is gone, and with it all that it was asked. */
  readonly lost: () => void
}

interface Question {
  readonly request: ScriptRequest
  readonly resolve: (channels: readonly PageChannel[]) => void
  readonly reject: (error: ScriptError) => void
  isSent: boolean
}

export function createPageLine({ send, later }: PageLineOptions): PageLine {
  const questions = new Map<number, Question>()
  let isReady = false
  let lastTicket = 0

  const put = (question: Question): void => {
    question.isSent = true
    send(question.request)
  }

  return {
    async ask(deed) {
      lastTicket += 1
      const ticket = lastTicket
      let callOff = (): void => undefined
      try {
        return await new Promise((resolve, reject) => {
          const question: Question = { request: { ticket, deed }, resolve, reject, isSent: false }
          questions.set(ticket, question)
          callOff = later(() => { reject(new ScriptError('late', 'Retro-Term did not answer in time.')) }, PATIENCE)
          if (isReady) put(question)
        })
      } finally {
        questions.delete(ticket)
        callOff()
      }
    },
    answer(answer) {
      const question = questions.get(answer.ticket)
      if ('refusal' in answer) question?.reject(new ScriptError('failed', answer.refusal))
      else question?.resolve(answer.channels)
    },
    ready() {
      isReady = true
      for (const question of questions.values()) if (!question.isSent) put(question)
    },
    lost() {
      isReady = false
      for (const question of questions.values()) if (question.isSent) question.reject(new ScriptError('failed', 'The monitor starts anew.'))
    },
  }
}

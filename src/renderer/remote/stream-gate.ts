import { CallBudget, parseStreamMessage, type StreamHeard } from '@shared/api'
import type { StreamListener } from '../terminal'
import { createBucket } from './bucket'
import { createLostCalls } from './lost-calls'

export interface StreamGateOptions {
  /** Seconds. */
  readonly now: () => number
  readonly later: (run: () => void, seconds: number) => () => void
  /** RetroTermBridge.remote.hear. */
  readonly hear: (session: string, heard: StreamHeard) => Promise<void>
  /** Whether a program works the monitor through the terminal of this shell. */
  readonly isLive: (session: string) => boolean
}

export interface StreamGate {
  /** `id`: PtySession.id of the shell of the channel, null while there is none. */
  channel(id: () => string | null): StreamListener
}

/** No text waits longer for main. */
const LONGEST_WAIT = 1
/** A second and at once: whoever prints a thousand of them gets a few answers. */
export const HELLOS = { most: 3, perSecond: 1 }
/** The client says one a second. They must not go under in a flood of calls. */
export const SIGNS = { most: 10, perSecond: 5 }
/** Until what was dropped is reported, and the ids in one report. */
const REPORT_SECONDS = 0.05
const MOST_IDS = 1000
/** Secrets that are told apart until the next report. One is right; a file may have another one in each call. */
const MOST_SECRETS = 4

type Id = string | number | null

/** The id under which a call waits for its answer; undefined when it wants none. What cannot be read has null (docs/api.md). */
function idOf(text: string): Id | undefined {
  try {
    const call: unknown = JSON.parse(text)
    if (typeof call !== 'object' || call === null || !('id' in call)) return undefined
    return typeof call.id === 'string' || typeof call.id === 'number' ? call.id : null
  } catch {
    return null
  }
}

/**
 * What programs say through their terminal, on its way to main: bounded, for they can print faster than anybody answers
 * (REMOTE-05), in order with the text around it (REMOTE-06), and with a word where a call is missing (REMOTE-45).
 */
export function createStreamGate({ now, later, hear, isLive }: StreamGateOptions): StreamGate {
  const waitFor = (heard: Promise<void>): Promise<void> => new Promise((resolve) => {
    const stop = later(resolve, LONGEST_WAIT)
    const goOn = (): void => {
      stop()
      resolve()
    }
    heard.then(goOn, goOn)
  })

  return {
    channel(id) {
      const [hellos, signs, calls] = [createBucket(HELLOS, now), createBucket(SIGNS, now), new CallBudget(now)]
      const lost = createLostCalls(now)
      /** Ids of calls that were dropped, by the secret they came with. */
      const dropped = new Map<string, Id[]>()
      let isReportDue = false
      let hasAsked = false

      const tell = (session: string, heard: StreamHeard, holdsUp: boolean): void | Promise<void> => {
        const done = hear(session, heard)
        if (holdsUp) return waitFor(done)
        done.catch(() => undefined)
      }

      const miss = (session: string, secret: string): void => { void tell(session, { kind: 'gap', secret }, false) }

      const report = (session: string, secret: string, ids: readonly Id[]): void => { void tell(session, { kind: 'dropped', secret, ids }, false) }

      /** Never one report for each call: only a full one goes before its time. */
      const drop = (session: string, secret: string, text: string): void => {
        // Without a program at work nobody would be answered.
        if (!isLive(session)) return
        const ids = dropped.get(secret) ?? []
        if (ids.length === 0 && dropped.size >= MOST_SECRETS) return
        const callId = idOf(text)
        if (callId === undefined) return
        ids.push(callId)
        dropped.set(secret, ids)
        if (ids.length >= MOST_IDS) {
          dropped.delete(secret)
          report(session, secret, ids)
        } else if (!isReportDue) {
          isReportDue = true
          later(() => {
            isReportDue = false
            for (const [one, waiting] of dropped) report(session, one, waiting)
            dropped.clear()
          }, REPORT_SECONDS)
        }
      }

      const mark = (kind: 'ended' | 'reset'): void | Promise<void> => {
        const session = id()
        if (session !== null && hasAsked) return tell(session, { kind }, isLive(session))
      }

      return {
        said(data, length) {
          const session = id()
          const message = parseStreamMessage(data)
          if (session === null || message === null) return
          if (message.kind === 'hello') {
            if (!hellos.take()) return
            hasAsked = true
            return tell(session, message, true)
          }
          const { kind, secret } = message
          if (kind !== 'call') {
            // What did not fit is no `open` that anybody could read.
            if (data.length < length || !signs.take()) return
            if (kind === 'open') lost.opened(secret)
            else if (kind === 'here' && lost.counted(secret, message.number)) miss(session, secret)
            return tell(session, message, kind === 'bye' && isLive(session))
          }
          // Whatever happens to it now, it has got here.
          if (lost.called(secret, message.number)) miss(session, secret)
          const isWhole = data.length === length
          if (calls.take(length)) return tell(session, isWhole ? message : { kind: 'long', secret }, isLive(session))
          if (isWhole) drop(session, secret, message.text)
        },
        ended: () => mark('ended'),
        reset: () => { void mark('reset') },
      }
    },
  }
}

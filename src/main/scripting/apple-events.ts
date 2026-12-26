import type { AppleEvent, AppleReply, NativeAddon } from '../native/native-addon'
import { EVENTS } from './dictionary'

/** So many may come before anybody is there to answer. */
const MOST_EARLY = 32

export type AppleEventHandler = (event: AppleEvent) => Promise<AppleReply>

/** Where Apple events come in. */
export interface AppleEvents {
  /** False when the app was built without the addon, or is not packed: then none ever comes. */
  readonly isThere: boolean
  /** Whoever answers them from now on, those that came earlier, too. It must not throw. */
  readonly serve: (handler: AppleEventHandler) => void
}

/** Takes over all events of the dictionary. As early as possible, because Cocoa's own answers can end the app. */
export function receiveAppleEvents(addon: Pick<NativeAddon, 'listen' | 'answer'> | null): AppleEvents {
  let handler: AppleEventHandler | null = null
  let early: AppleEvent[] = []

  const handle = (event: AppleEvent): void => {
    if (handler !== null) void handler(event).then((reply) => addon?.answer(event.ticket, reply))
    else if (early.length < MOST_EARLY) early.push(event)
    else addon?.answer(event.ticket, { error: { number: -10_000, message: 'Too many events are waiting.' } })
  }

  addon?.listen(Object.values(EVENTS), handle)
  return {
    isThere: addon !== null,
    serve(next) {
      handler = next
      const waiting = early
      early = []
      waiting.forEach(handle)
    },
  }
}

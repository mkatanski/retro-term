import { createBucket } from './bucket'

/** Misses the calls of a conversation that never got here (REMOTE-45): tmux drops what comes while it draws anew. */
export interface LostCalls {
  /** A conversation with this secret begins. Only from now on its calls are counted. */
  opened(secret: string): void
  /** This is call number so many. True when at least one before it is missing, and that has not been said yet. */
  called(secret: string, number: number): boolean
  /** So many calls have been made by now. True when the last one is missing. */
  counted(secret: string, number: number): boolean
}

/**
 * Conversations that are followed; the one that has been silent for longest goes first. More than can be opened within a
 * second, so that a file with made up ones does not put a real one out: that is heard once a second.
 */
const MOST_OPENED = 16
/** Of one conversation. The first one ends it, so this is for a file only (NFR-09). */
const GAPS = { most: 3, perSecond: 1 }

interface Conversation {
  last: number
  readonly gaps: { take(): boolean }
}

/** `now` counts seconds. */
export function createLostCalls(now: () => number): LostCalls {
  const conversations = new Map<string, Conversation>()

  /** `next`: how far beyond the last call a message may be when nothing is missing. */
  const heard = (secret: string, number: number, next: 0 | 1): boolean => {
    const one = conversations.get(secret)
    if (one === undefined) return false
    conversations.delete(secret)
    conversations.set(secret, one)
    const isMissing = number > one.last + next
    one.last = Math.max(one.last, number)
    return isMissing && one.gaps.take()
  }

  return {
    opened(secret) {
      conversations.delete(secret)
      conversations.set(secret, { last: 0, gaps: createBucket(GAPS, now) })
      const [oldest] = conversations.keys()
      if (conversations.size > MOST_OPENED && oldest !== undefined) conversations.delete(oldest)
    },
    called: (secret, number) => heard(secret, number, 1),
    counted: (secret, number) => heard(secret, number, 0),
  }
}

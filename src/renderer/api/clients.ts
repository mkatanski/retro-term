import { API_LIMITS, MONITOR_KEYS, type ApiEvent, type ApiNotice, type MonitorKey, type MonitorState, type MonitorValues, type ScreenPart } from '@shared/api'

/** Those that stay after their connection has ended, one for each channel, come on top of the connected ones. */
const MOST = 2 * API_LIMITS.clients

/** What every client has been told, so that it hears of each change once (API-04). */
export interface Clients {
  readonly ids: readonly number[]
  readonly isFull: boolean
  /** The channel it belongs to; null for one that is not known. */
  sessionOf(client: number): string | null
  /** From now on it knows this. Returns it as the client is to see it: the size is that of its part, if it has one. */
  told(client: number, session: string, state: MonitorState): MonitorState
  /** The part of the screen that it has; null for all of it. */
  partOf(client: number): ScreenPart | null
  /** From now on it has only this part, and knows its size. It keeps it until it is forgotten. */
  confine(client: number, part: ScreenPart): void
  /** It has set these itself, and need not hear of them. */
  knows(client: number, keys: readonly MonitorKey[], values: MonitorValues): void
  forget(client: number): void
  /** Tells those that know something else how it is now. */
  announce(stateOf: (session: string) => MonitorState | null): void
}

interface Known {
  readonly session: string
  readonly state: MonitorState
  readonly part: ScreenPart | null
}

const asSeenFrom = (part: ScreenPart | null, state: MonitorState): MonitorState => (part === null ? state : { ...state, cols: part.cols, rows: part.rows })

const isSame = (one: MonitorValues, other: MonitorValues): boolean => MONITOR_KEYS.every((key) => one[key] === other[key])

/** What has happened between two states, in the order in which a program wants to know. */
function eventsBetween(before: MonitorState, now: MonitorState): ApiEvent[] {
  return [
    ...(before.shown === now.shown ? [] : [{ name: 'shown', shown: now.shown } as const]),
    ...(before.cols === now.cols && before.rows === now.rows ? [] : [{ name: 'resize', cols: now.cols, rows: now.rows } as const]),
    ...(before.idle === now.idle ? [] : [{ name: 'idle', idle: now.idle } as const]),
    ...(isSame(before.values, now.values) ? [] : [{ name: 'values', values: now.values } as const]),
  ]
}

export function createClients(tell: (notice: ApiNotice) => void): Clients {
  const known = new Map<number, Known>()

  return {
    get ids() {
      return [...known.keys()]
    },
    get isFull() {
      return known.size >= MOST
    },
    sessionOf: (client) => known.get(client)?.session ?? null,
    told(client, session, state) {
      const part = known.get(client)?.part ?? null
      const seen = asSeenFrom(part, state)
      known.set(client, { session, state: seen, part })
      return seen
    },
    partOf: (client) => known.get(client)?.part ?? null,
    confine(client, part) {
      const one = known.get(client)
      if (one !== undefined) known.set(client, { ...one, part, state: asSeenFrom(part, one.state) })
    },
    knows(client, keys, values) {
      const one = known.get(client)
      if (one === undefined) return
      const next: { -readonly [Key in MonitorKey]: MonitorValues[Key] } = { ...one.state.values }
      const learn = <Key extends MonitorKey>(key: Key): void => { next[key] = values[key] }
      keys.forEach(learn)
      known.set(client, { ...one, state: { ...one.state, values: next } })
    },
    forget(client) {
      known.delete(client)
    },
    announce(stateOf) {
      const states = new Map<string, MonitorState | null>()
      for (const [client, { session, state: before, part }] of [...known]) {
        const all = states.has(session) ? states.get(session) : stateOf(session)
        states.set(session, all ?? null)
        if (all === null || all === undefined) continue
        const state = asSeenFrom(part, all)
        const events = eventsBetween(before, state)
        if (events.length === 0) continue
        known.set(client, { session, state, part })
        for (const event of events) tell({ client, event })
      }
    },
  }
}

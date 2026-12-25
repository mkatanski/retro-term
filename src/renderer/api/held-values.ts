import { MONITOR_KEYS, type MonitorKey, type MonitorPatch, type MonitorValues } from '@shared/api'
import { createHolds } from './holds'

/**
 * So long after the user has let go of a knob, no program takes it again. One that sets the value all the time would
 * otherwise turn it back while the user still has a hand on it (API-05).
 */
export const HAND_SECONDS = 2

/** Values of the monitor that the programs of one channel hold. */
export interface HeldValues {
  set(client: number, patch: MonitorPatch): void
  release(client: number): void
  /** The user has changed these: whoever sets them now has to wait. */
  takeBack(keys: readonly MonitorKey[], t: number): void
  /** Those that count now. The same object until they change. */
  at(t: number): Partial<MonitorValues>
  /** When others will count without anything happening; Infinity for never. */
  nextChange(t: number): number
}

type Mutable<Values> = { -readonly [Key in keyof Values]: Values[Key] }

export function createHeldValues(): HeldValues {
  const holds = createHolds<MonitorValues>(MONITOR_KEYS)
  /** Until when a value is in the hand of the user, whether or not a program held it. */
  const inHand = new Map<MonitorKey, number>()
  let current: Partial<MonitorValues> = {}

  const isInHand = (key: MonitorKey, t: number): boolean => t < (inHand.get(key) ?? Number.NEGATIVE_INFINITY)

  return {
    set(client, patch) {
      holds.set(client, patch)
    },
    release(client) {
      holds.release(client)
    },
    takeBack(keys, t) {
      for (const key of keys) {
        inHand.set(key, t + HAND_SECONDS)
        holds.drop(key)
      }
    },
    at(t) {
      const next: Mutable<Partial<MonitorValues>> = {}
      const take = <Key extends MonitorKey>(key: Key): void => {
        const held = holds.get(key)
        if (held !== undefined && !isInHand(key, t)) next[key] = held.value
      }
      MONITOR_KEYS.forEach(take)
      if (MONITOR_KEYS.some((key) => next[key] !== current[key])) current = next
      return current
    },
    nextChange: (t) => Math.min(...holds.names.map((key) => (isInHand(key, t) ? inHand.get(key) ?? t : Number.POSITIVE_INFINITY)), Number.POSITIVE_INFINITY),
  }
}

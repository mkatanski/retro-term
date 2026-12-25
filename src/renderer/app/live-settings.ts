import type { Settings } from '@shared/settings'
import { createPictureGate, type Programs } from '../api'
import type { EffectsDirector } from '../effects'
import type { SettingsEffects } from './settings-effects'
import { changedKeys, type ChangedBy, type SettingsStore } from './settings-store'

/** Look again this soon while something waits for its turn. */
const LOOK_AGAIN = 0.05

export interface LiveSettingsOptions {
  /** What the user has set. */
  readonly store: SettingsStore
  readonly now: () => number
  readonly programs: Pick<Programs, 'over' | 'load' | 'takeBack'>
  readonly mayChange: EffectsDirector['mayChange']
  readonly effects: Pick<SettingsEffects, 'changed' | 'pretendLoad'>
}

/**
 * The settings that count now: those of the user, with what programs hold laid over them (API-04). Everything but the
 * settings screen reads these; what is stored are always the user's.
 */
export interface LiveSettings extends Pick<SettingsStore, 'current' | 'set'> {
  /** For SettingsStoreOptions.onChange. */
  stored(next: Settings, previous: Settings, by: ChangedBy): void
  /** The user has turned to another channel or another screen, where other things are held. */
  switched(): void
  /** Call once a frame: shows what programs have changed, as far as it may be shown now. */
  look(t: number): void
  nextChange(t: number): number
}

const NOTHING: ReadonlySet<keyof Settings> = new Set()

export function createLiveSettings({ store, now, programs, mayChange, effects }: LiveSettingsOptions): LiveSettings {
  let current = store.current
  let load: number | null = null
  let isWaiting = false
  const gate = createPictureGate(current, mayChange)

  /** `free`: what the user has changed. True when anything is different now. */
  const show = (free: ReadonlySet<keyof Settings>, by: ChangedBy | 'program', t: number): boolean => {
    const wanted = programs.over(store.current, t)
    const previous = current
    if (changedKeys(wanted, previous).length > 0) current = gate.pass(previous, wanted, t, free)
    isWaiting = changedKeys(wanted, current).length > 0
    if (current !== previous) effects.changed(current, previous, by)
    const nextLoad = programs.load(t)
    if (nextLoad !== load) effects.pretendLoad(nextLoad, current)
    load = nextLoad
    return current !== previous
  }

  return {
    get current() {
      return current
    },
    stored(next, previous, by) {
      const t = now()
      const keys = changedKeys(next, previous)
      programs.takeBack(keys, t)
      // The settings screen wants to know of a change that nothing else shows, too.
      if (!show(new Set(keys), by, t)) effects.changed(current, current, by)
    },
    set(patch, by = 'monitor') {
      const t = now()
      const keys = Object.keys(patch) as (keyof Settings)[]
      programs.takeBack(keys, t)
      store.set(patch, by)
      // Nothing is stored when the user had set the same before.
      show(new Set(keys), by, t)
    },
    switched() {
      show(new Set(Object.keys(current) as (keyof Settings)[]), 'program', now())
    },
    look(t) {
      show(NOTHING, 'program', t)
    },
    nextChange: (t) => (isWaiting ? t + LOOK_AGAIN : Number.POSITIVE_INFINITY),
  }
}

import { sanitizeSettings, type Settings } from '@shared/settings'

/** Where the user made a change: on the settings screen, which shows it itself, or anywhere else. */
export type ChangedBy = 'panel' | 'monitor'

export interface SettingsStoreOptions {
  readonly initial: Settings
  /** Answers with all settings as they are stored afterwards. */
  readonly save: (patch: Partial<Settings>) => Promise<Settings>
  readonly onChange: (next: Settings, previous: Settings, by: ChangedBy) => void
}

export interface SettingsStore {
  /** The same object until something changes. */
  readonly current: Settings
  set(patch: Partial<Settings>, by?: ChangedBy): void
  /** Settings announced by main. */
  readonly receive: (settings: Settings) => void
}

/** Those that are different in the two. */
export const changedKeys = (a: Settings, b: Settings): (keyof Settings)[] => (Object.keys(a) as (keyof Settings)[]).filter((key) => a[key] !== b[key])

/** The renderer's copy of the settings: changes show at once, main keeps them. */
export function createSettingsStore({ initial, save, onChange }: SettingsStoreOptions): SettingsStore {
  let current = initial
  /** Changes main has not answered yet. Until then what it says is older than what is shown. */
  let unanswered = 0

  const adopt = (wanted: Partial<Settings>, by: ChangedBy): void => {
    // What comes from main is a copy: the list of shortcuts is the same one only once it has been compared.
    const next = sanitizeSettings({ ...current, ...wanted }, current)
    if (changedKeys(next, current).length === 0) return
    const previous = current
    current = next
    onChange(next, previous, by)
  }

  const store = async (patch: Partial<Settings>): Promise<void> => {
    unanswered += 1
    try {
      const saved = await save(patch)
      if (unanswered === 1) adopt(saved, 'monitor')
    } catch (error) {
      console.warn('The settings could not be saved', error)
    } finally {
      unanswered -= 1
    }
  }

  return {
    get current() {
      return current
    },
    set(patch, by = 'monitor') {
      adopt(patch, by)
      void store(patch)
    },
    receive(settings) {
      if (unanswered === 0) adopt(settings, 'monitor')
    },
  }
}

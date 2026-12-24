import { sanitizeSettings, type Settings } from '@shared/settings'

export interface SettingsStoreOptions {
  readonly initial: Settings
  /** Answers with all settings as they are stored afterwards. */
  readonly save: (patch: Partial<Settings>) => Promise<Settings>
  readonly onChange: (next: Settings, previous: Settings) => void
}

export interface SettingsStore {
  /** The same object until something changes. */
  readonly current: Settings
  set(patch: Partial<Settings>): void
  /** Settings announced by main. */
  receive(settings: Settings): void
}

const isEqual = (a: Settings, b: Settings): boolean => (Object.keys(a) as (keyof Settings)[]).every((key) => a[key] === b[key])

/** The renderer's copy of the settings: changes show at once, main keeps them. */
export function createSettingsStore({ initial, save, onChange }: SettingsStoreOptions): SettingsStore {
  let current = initial
  /** Changes main has not answered yet. Until then what it says is older than what is shown. */
  let unanswered = 0

  const adopt = (next: Settings): void => {
    if (isEqual(next, current)) return
    const previous = current
    current = next
    onChange(next, previous)
  }

  const store = async (patch: Partial<Settings>): Promise<void> => {
    unanswered += 1
    try {
      const saved = await save(patch)
      if (unanswered === 1) adopt(saved)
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
    set(patch) {
      adopt(sanitizeSettings({ ...current, ...patch }, current))
      void store(patch)
    },
    receive(settings) {
      if (unanswered === 0) adopt(settings)
    },
  }
}

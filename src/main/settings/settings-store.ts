import type { Unsubscribe } from '@shared/ipc'
import { sanitizeSettings, type Settings } from '@shared/settings'

export interface SettingsFile {
  read(): unknown
  save(settings: Settings): void
}

const SETTING_NAMES = Object.keys(sanitizeSettings(undefined)) as (keyof Settings)[]

/** The current settings. Everything that comes in, from disk or from the renderer, is validated here. */
export class SettingsStore {
  readonly #file: SettingsFile
  readonly #listeners = new Set<(settings: Settings) => void>()
  #settings: Settings

  constructor(file: SettingsFile) {
    this.#file = file
    this.#settings = sanitizeSettings(file.read())
  }

  get(): Settings {
    return this.#settings
  }

  set(patch: unknown): Settings {
    const next = sanitizeSettings(patch, this.#settings)
    if (!differs(next, this.#settings)) return this.#settings
    this.#settings = next
    this.#file.save(next)
    for (const listener of this.#listeners) listener(next)
    return next
  }

  onChange(listener: (settings: Settings) => void): Unsubscribe {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}

const differs = (a: Settings, b: Settings): boolean => SETTING_NAMES.some((name) => a[name] !== b[name])

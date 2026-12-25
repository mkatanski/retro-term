import type { ShortcutRegistrar } from './global-key'

/** Stands in for macOS in tests: nothing outside the app ever hears of its shortcuts. */
export class FakeRegistrar implements ShortcutRegistrar {
  /** Shortcuts that belong to another app. */
  readonly taken: Set<string>
  /** Every shortcut that was asked for. */
  readonly attempts: string[] = []
  readonly #handlers = new Map<string, () => void>()

  constructor(taken: Iterable<string> = []) {
    this.taken = new Set(taken)
  }

  get registered(): string[] {
    return [...this.#handlers.keys()]
  }

  register(accelerator: string, onPress: () => void): boolean {
    this.attempts.push(accelerator)
    if (this.taken.has(accelerator)) return false
    this.#handlers.set(accelerator, onPress)
    return true
  }

  unregister(accelerator: string): void {
    this.#handlers.delete(accelerator)
  }

  /** As if the user had pressed it in another app. False when nobody listens. */
  press(accelerator: string): boolean {
    const handler = this.#handlers.get(accelerator)
    handler?.()
    return handler !== undefined
  }
}

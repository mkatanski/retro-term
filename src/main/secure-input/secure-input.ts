import type { SecureInputState } from '@shared/ipc'
import { PasswordWatch, type PasswordWatchOptions } from './password-watch'
import type { SecureSwitch } from './secure-switch'

export interface SecureInputOptions {
  readonly keyboard: SecureSwitch
  readonly ask: PasswordWatchOptions['ask']
  /** The device of a shell, e.g. `/dev/ttys012`. */
  readonly terminalOf: (id: string) => string | null
  /** `secureInput` of the settings: look for passwords. By hand it can be switched on all the same. */
  readonly automatic: () => boolean
  readonly onChange: (state: SecureInputState) => void
}

const OFF: SecureInputState = { on: false, byHand: false }

/**
 * Keeps other apps from listening while a password is typed (SEC-01), or for as long as the user wants (SEC-03), and
 * only while the window has the keyboard. Whatever is not known counts as a reason to turn it off.
 */
export class SecureInput {
  readonly #options: SecureInputOptions
  readonly #watch: PasswordWatch
  #hasKeyboard = false
  #shown: string | null = null
  #followed: string | null = null
  #readsPassword = false
  #byHand = false
  #isOver = false
  #state = OFF

  constructor(options: SecureInputOptions) {
    this.#options = options
    this.#watch = new PasswordWatch({
      ask: options.ask,
      onAnswer: (reads) => {
        this.#readsPassword = reads
        this.#update()
      },
    })
  }

  get state(): SecureInputState {
    return this.#state
  }

  /** The window has the keyboard, or some other window or app. */
  setKeyboard(has: boolean): void {
    this.#hasKeyboard = has
    this.#update()
  }

  /** The shell on the tube; null for none. */
  show(id: string | null): void {
    this.#shown = id
    this.#update()
  }

  /** Something was typed into this shell, or it has printed something. */
  touched(id: string): void {
    if (id === this.#shown) this.#watch.touched()
  }

  /** The shell has ended, or its channel is closed. Should that come back, the page shows it again. */
  gone(id: string): void {
    if (id === this.#shown) this.show(null)
  }

  settingsChanged(): void {
    this.#update()
  }

  toggle(): SecureInputState {
    this.#byHand = !this.#byHand
    this.#update()
    return this.#state
  }

  /** The page is lost, and with it whatever it had asked for. */
  letGo(): void {
    this.#byHand = false
    this.show(null)
  }

  /** From now on it is off, whatever happens. */
  dispose(): void {
    this.#isOver = true
    this.letGo()
  }

  #update(): void {
    const { keyboard, terminalOf, automatic, onChange } = this.#options
    const mayBeOn = this.#hasKeyboard && !this.#isOver
    const followed = mayBeOn && this.#shown !== null && automatic() ? terminalOf(this.#shown) : null
    if (followed !== this.#followed) {
      this.#followed = followed
      // What was known is about another terminal, or from another time.
      this.#readsPassword = false
      this.#watch.follow(followed)
    }
    const { on, byHand } = this.#state
    const next: SecureInputState = { on: mayBeOn && (this.#byHand || this.#readsPassword), byHand: this.#byHand && !this.#isOver }
    if (next.on === on && next.byHand === byHand) return
    this.#state = next
    if (next.on !== on) keyboard.set(next.on)
    onChange(next)
  }
}

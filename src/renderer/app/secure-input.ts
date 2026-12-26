import type { RetroTermBridge, SecureInputState } from '@shared/ipc'

export interface SecureInputOptions {
  readonly bridge: RetroTermBridge['secureInput']
  readonly bank: { readonly shown: { readonly id: string | null } }
  /** On the tube. */
  readonly notice: (text: string) => void
  /** To a screen reader, for as long as it is so. */
  readonly say: (text: string) => void
  readonly onChange: () => void
}

/** What the page knows of secure keyboard entry. Main decides (SEC-01). */
export interface SecureInput {
  /** No other program can listen to the keys now. */
  readonly isOn: boolean
  /** The user has switched it on, and it comes back with the keyboard (SEC-03). */
  readonly isByHand: boolean
  /** Tells main when there is another shell on the tube. */
  readonly look: () => void
  readonly toggle: () => void
}

const noticeOf = ({ on, byHand }: SecureInputState): string => {
  if (byHand) return 'SECURE INPUT ON'
  return on ? 'SECURE INPUT FOR PASSWORD ONLY' : 'SECURE INPUT OFF'
}

export function createSecureInput({ bridge, bank, notice, say, onChange }: SecureInputOptions): SecureInput {
  let state: SecureInputState = { on: false, byHand: false }
  let shown: string | null = null

  bridge.onChange((next) => {
    if (next.on !== state.on) say(next.on ? 'Secure keyboard entry is on' : '')
    state = next
    onChange()
  })

  return {
    get isOn() {
      return state.on
    },
    get isByHand() {
      return state.byHand
    },
    look() {
      const { id } = bank.shown
      if (id === shown) return
      shown = id
      bridge.show(id)
    },
    toggle() {
      bridge.toggle().then(
        (next) => {
          notice(noticeOf(next))
          onChange()
        },
        (error: unknown) => { console.warn('Secure keyboard entry could not be switched', error) },
      )
    },
  }
}

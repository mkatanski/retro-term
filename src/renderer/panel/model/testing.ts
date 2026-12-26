import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { PAGE_IDS, type PageId } from '../catalog/rows'
import type { Effect, KeyInput, PanelEvent, Reduction } from './events'
import { reduce } from './reduce'
import { initialState, type PanelState } from './state'

const KEY_OF_CODE: Readonly<Record<string, string>> = { Space: ' ', Slash: '/', Minus: '-', Equal: '=', Comma: ',', BracketLeft: '[', BracketRight: ']' }

/** A key as the browser reports it, from a spelling such as `Cmd+Shift+KeyE` or `ArrowLeft`. */
export function keyInput(spelling: string, repeat = false): KeyInput {
  const parts = spelling.split('+')
  const code = parts.pop() ?? ''
  const shiftKey = parts.includes('Shift')
  const letter = /^Key([A-Z])$/.exec(code)?.[1]
  const key = letter !== undefined ? (shiftKey ? letter : letter.toLowerCase()) : /^Digit(\d)$/.exec(code)?.[1] ?? KEY_OF_CODE[code] ?? code
  return { code, key, metaKey: parts.includes('Cmd'), ctrlKey: parts.includes('Ctrl'), altKey: parts.includes('Alt'), shiftKey, repeat }
}

/** The key that opens a page. */
export const pageKey = (page: PageId): string => `Digit${(PAGE_IDS.indexOf(page) + 1) % 10}`

/** A modifier going down on its own. */
export const modifierDown = (name: 'Meta' | 'Control' | 'Alt' | 'Shift', held: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>>): KeyInput =>
  ({ code: `${name}Left`, key: name, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false, ...held })

type Loose = PanelEvent extends infer Event ? (Event extends { readonly t: number } ? Omit<Event, 't'> & { readonly t?: number } : never) : never

/** A screen to play on: remembers the state, the time and everything that was to happen outside. */
export class Player {
  state: PanelState
  t = 100
  readonly effects: Effect[] = []
  last: Reduction | null = null

  constructor(settings: Partial<Settings> = {}, size = { cols: 104, rows: 20 }) {
    const full = { ...DEFAULT_SETTINGS, ...settings }
    this.state = reduce({ ...initialState(full), size }, { type: 'open', settings: full, t: this.t }).state
  }

  send(event: Loose): this {
    const result = reduce(this.state, { t: this.t, ...event })
    this.last = result
    this.state = result.state
    this.effects.push(...result.effects)
    return this
  }

  /** Presses keys one after the other, `seconds` apart. */
  press(...spellings: string[]): this {
    for (const spelling of spellings) {
      this.t += 3
      this.send({ type: 'key', key: keyInput(spelling) })
    }
    return this
  }

  wait(seconds: number): this {
    this.t += seconds
    return this
  }

  get settings(): Settings {
    return this.state.settings
  }

  /** Id of the focused row, or `dial`. */
  get focus(): string {
    if (this.state.find !== null) return this.state.find.focus ?? 'none'
    return this.state.focus.kind === 'dial' ? 'dial' : this.state.focus.id
  }

  get patches(): Partial<Settings>[] {
    return this.effects.flatMap((effect) => (effect.type === 'set' ? [effect.patch] : []))
  }

  get message(): string {
    return this.state.message?.text ?? ''
  }
}

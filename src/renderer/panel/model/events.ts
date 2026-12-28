import type { TrustedServer } from '@shared/api'
import type { KeyPress } from '@shared/accelerator'
import type { DropDownState, ShellList } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { PageId } from '../catalog/rows'
import type { PanelAction } from '../types'

export interface KeyInput extends KeyPress {
  readonly repeat: boolean
}

/** A hint of the key line: a click on it does what its key does. */
export type HintId = 'left' | 'right' | 'return' | 'delete' | 'reset' | 'undo' | 'find' | 'tab' | 'esc'
/** Buttons of the drawers. */
export type ButtonId = 'move' | 'leave' | 'clear' | 'cancel' | 'keep' | 'restore' | 'set' | 'run' | 'remove'

export type Happening =
  | { readonly type: 'open'; readonly settings: Settings }
  | { readonly type: 'close' }
  | { readonly type: 'resize'; readonly cols: number; readonly rows: number }
  /** The settings are these now, whoever changed them. */
  | { readonly type: 'settings'; readonly settings: Settings }
  | { readonly type: 'drop-down'; readonly state: DropDownState }
  | { readonly type: 'shells'; readonly shells: ShellList }
  | { readonly type: 'servers'; readonly servers: readonly TrustedServer[] }
  | { readonly type: 'key'; readonly key: KeyInput }
  | { readonly type: 'keyup'; readonly key: KeyInput }
  /** The window lost the keyboard. */
  | { readonly type: 'blur' }
  | { readonly type: 'hover'; readonly row: string | null; readonly key: string | null }
  /** A click that only focuses: on a label, or from assistive technology. */
  | { readonly type: 'focus'; readonly row: string | null }
  | { readonly type: 'page'; readonly page: PageId }
  /** Goes to a row wherever it is, also while the screen is closed (PAL-03). */
  | { readonly type: 'go-to'; readonly row: string }
  | { readonly type: 'pick'; readonly row: string; readonly index: number }
  | { readonly type: 'flip'; readonly row: string }
  /** A slider's needle was taken; with a value, it jumps there first. */
  | { readonly type: 'grab'; readonly row: string; readonly value: number | null }
  | { readonly type: 'drag'; readonly value: number }
  | { readonly type: 'drop' }
  /** What Return does on the row. */
  | { readonly type: 'activate'; readonly row: string }
  /** A click on a slider's reading. */
  | { readonly type: 'type'; readonly row: string }
  | { readonly type: 'button'; readonly button: ButtonId }
  /** The pointer is on an entry of the open list. */
  | { readonly type: 'mark'; readonly index: number }
  /** An entry of the open list was clicked. */
  | { readonly type: 'choose'; readonly index: number }
  /** What the input for the text of a key holds now, and what is marked in it. */
  | { readonly type: 'write'; readonly text: string; readonly from: number; readonly to: number }
  /** A click in the drawn text of a key. */
  | { readonly type: 'caret'; readonly at: number }
  /** What was on the clipboard when the text of a key asked for it. */
  | { readonly type: 'paste'; readonly text: string }
  | { readonly type: 'hint'; readonly hint: HintId }
  /** A key or modifier of the drawn keyboard, named as in an accelerator. */
  | { readonly type: 'cap'; readonly key: string }
  | { readonly type: 'wheel'; readonly lines: number }
  | { readonly type: 'scroll-to'; readonly line: number }
  /** A click on the notice of a calling channel. */
  | { readonly type: 'answer' }

/** Everything that can happen to the screen; `t` is seconds on the app's clock. */
export type PanelEvent = Happening & { readonly t: number }

export type Effect =
  | { readonly type: 'set'; readonly patch: Partial<Settings> }
  | { readonly type: 'run'; readonly action: PanelAction }
  /** Copy the lines of SERVICE. */
  | { readonly type: 'copy' }
  | { readonly type: 'copy-text'; readonly text: string }
  /** Ask for the clipboard; the answer is a `paste`. */
  | { readonly type: 'paste' }
  | { readonly type: 'close' }
  /** Main is to take this server off the list of the trusted ones, or all of them. */
  | { readonly type: 'forget'; readonly server: number | 'all' }

export interface Out {
  readonly state: PanelState
  readonly effects: readonly Effect[]
}

export interface Reduction extends Out {
  /** The key was the screen's: the browser must not act on it. False lets a shortcut of the menu through. */
  readonly prevent: boolean
}

import type { PanelState } from './state'

export const out = (state: PanelState, ...effects: Effect[]): Out => ({ state, effects })

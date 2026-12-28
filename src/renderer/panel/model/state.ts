import type { TrustedServer } from '@shared/api'
import type { CommandId } from '@shared/commands'
import type { DropDownState, ShellList } from '@shared/ipc'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import type { Modifier } from '../catalog/caps'
import type { PageId } from '../catalog/rows'

export type Focus = { readonly kind: 'dial' } | { readonly kind: 'row'; readonly id: string }

/** One thing undo takes back. */
export interface Step {
  /** Row that changed, or 'restore'. */
  readonly subject: string
  readonly before: Partial<Settings>
  readonly after: Partial<Settings>
  readonly at: number
  /** Changes of one drag belong together, however long it takes: the drag's id, or null. */
  readonly drag: number | null
}

export type RecorderMode = 'waiting' | 'holding' | 'refused' | 'taken'

export interface RecorderState {
  /** The shortcut row it belongs to. */
  readonly row: string
  readonly mode: RecorderMode
  /** Modifiers held on the keyboard. */
  readonly held: readonly Modifier[]
  /** Modifiers clicked on the drawn keyboard: they stay until the shortcut is complete. */
  readonly latched: readonly Modifier[]
  /** The shortcut that was refused or is taken. */
  readonly pressed: string | null
  readonly problem: 'needs-command' | 'reserved' | null
  readonly owner: CommandId | null
  readonly choice: 'move' | 'leave'
}

export interface FindState {
  readonly text: string
  /** A shortcut that was pressed to see whose it is. */
  readonly looked: string | null
  readonly focus: string | null
}

export interface RestoreState {
  readonly openedAt: number
  readonly choice: 'keep' | 'restore'
}

/** The text of a key while it is written. A real input holds it (dead keys, input methods), and this says the same. */
export interface WritingState {
  readonly text: string
  /** What is marked in it, as the input counts; the same twice for a cursor. */
  readonly from: number
  readonly to: number
  /** Return follows the text. */
  readonly run: boolean
  /** Whether the text or the switch for Return has the keyboard. */
  readonly at: 'text' | 'run'
}

/** Whether a server, or all of them, is to go off the list of the trusted ones. There is no undo for it. */
export interface AskingState {
  /** Its number, as main has given it out. */
  readonly server: number | 'all'
  readonly openedAt: number
  readonly choice: 'remove' | 'keep'
}

/** The open list of a row. */
export interface PickerState {
  readonly row: string
  /** The entry Return takes. */
  readonly marked: number
  /** First entry in view after the pointer or the wheel was used; null follows the mark. */
  readonly scroll: number | null
  /** Letters typed to find an entry. Those that follow each other closely belong together. */
  readonly sought: { readonly text: string; readonly at: number } | null
  /** Takes the place of the list, and so does the next. */
  readonly writing: WritingState | null
  readonly asking: AskingState | null
}

export interface Motion {
  readonly kind: 'open' | 'page'
  readonly at: number
  /** The page the needle comes from. */
  readonly from: PageId
}

/** Everything the screen remembers. Rows are named, never placed: the layout follows from this and the window. */
export interface PanelState {
  readonly open: boolean
  /** Cells of the screen. */
  readonly size: { readonly cols: number; readonly rows: number }
  readonly settings: Settings
  readonly dropDown: DropDownState
  /** Whether scripts can reach the app at all (SCRIPT-01). */
  readonly hasScripting: boolean
  /** The shells of this machine; null until main has said which. */
  readonly shells: ShellList | null
  /** Those that are not asked about, as main has told them. */
  readonly servers: readonly TrustedServer[]
  readonly page: PageId
  readonly focus: Focus
  /** The row last focused on each page. */
  readonly remembered: Readonly<Partial<Record<PageId, string>>>
  /** Row under the resting pointer. */
  readonly hover: string | null
  /** Key of the drawn keyboard under the pointer. */
  readonly hoverKey: string | null
  /** First line in view after the wheel was used; null follows the focus. */
  readonly scroll: number | null
  readonly drag: { readonly row: string; readonly before: number; readonly id: number } | null
  readonly typed: { readonly row: string; readonly text: string } | null
  readonly recorder: RecorderState | null
  readonly restore: RestoreState | null
  readonly picker: PickerState | null
  readonly find: FindState | null
  readonly undo: readonly Step[]
  readonly redo: readonly Step[]
  readonly message: { readonly text: string; readonly until: number } | null
  readonly motion: Motion | null
}

export const UNDO_STEPS = 100
/** Changes of one setting that follow each other faster than this are one step. */
export const SAME_STEP_SECONDS = 2
/** A Return or click this soon after the question appeared was not meant for it. */
export const RESTORE_GUARD_SECONDS = 0.3

/** A letter this soon after the last one goes on with the same word. */
export const SAME_WORD_SECONDS = 1

export const initialState = (settings: Settings = DEFAULT_SETTINGS): PanelState => ({
  open: false,
  size: { cols: 104, rows: 20 },
  settings,
  dropDown: 'off',
  hasScripting: true,
  shells: null,
  servers: [],
  page: 'picture',
  focus: { kind: 'row', id: 'phosphor' },
  remembered: {},
  hover: null,
  hoverKey: null,
  scroll: null,
  drag: null,
  typed: null,
  recorder: null,
  restore: null,
  picker: null,
  find: null,
  undo: [],
  redo: [],
  message: null,
  motion: null,
})

/**
 * A shortcut only is a key now, because one is being recorded or looked up: neither the menu nor macOS may act on it.
 * An open list takes letters, not shortcuts, so with one the menu hears them again, wherever it was opened.
 */
export const takesShortcuts = ({ recorder, find, picker }: PanelState): boolean => recorder !== null || (find !== null && picker === null)

import type { CommandId } from '@shared/commands'
import type { DropDownState } from '@shared/ipc'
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

export const initialState = (settings: Settings = DEFAULT_SETTINGS): PanelState => ({
  open: false,
  size: { cols: 104, rows: 20 },
  settings,
  dropDown: 'off',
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
  find: null,
  undo: [],
  redo: [],
  message: null,
  motion: null,
})

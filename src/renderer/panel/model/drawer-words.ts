import { commandInfo } from '@shared/commands'
import { accelerator, capsText } from '../catalog/caps'
import { rowOf } from '../catalog/rows'
import { restoreSummary, shortcutOf } from '../catalog/values'
import type { ButtonId } from './events'
import type { AskingState, PanelState, RecorderState } from './state'

export interface DrawerButton {
  readonly id: ButtonId
  /** A key that does the same, where the button stands for one. */
  readonly key: string | null
  readonly text: string
  readonly chosen: boolean
}

export interface DrawerWords {
  /** Name of the question, as it is read out. */
  readonly name: string
  /** What stands beside the label: a prompt, or null where caps are drawn. */
  readonly prompt: string | null
  /** The shortcut whose caps are drawn beside the label, and whether it is crossed out. */
  readonly caps: { readonly shortcut: string; readonly struck: boolean; readonly open: boolean } | null
  readonly lines: readonly string[]
  readonly buttons: readonly DrawerButton[]
}

const HOW = 'Hold CMD, or CTRL and OPT, or use F13 to F20.'
const KEYS: readonly DrawerButton[] = [
  { id: 'clear', key: 'DELETE', text: 'no shortcut', chosen: false },
  { id: 'cancel', key: 'ESC', text: 'leave it', chosen: false },
]

const held = ({ held, latched }: RecorderState): string => accelerator([...held, ...latched], '').replace(/\+$/, '')

/** Everything the drawer of the recorder says. */
export function recorderWords(state: PanelState): DrawerWords | null {
  const { recorder, settings } = state
  const row = recorder === null ? undefined : rowOf(recorder.row)
  if (recorder === null || row?.kind !== 'shortcut') return null
  const name = `New shortcut for ${commandInfo(row.command).label}`
  const label = commandInfo(row.command).label.toUpperCase()
  const pressed = recorder.pressed ?? ''
  switch (recorder.mode) {
    case 'waiting': return { name, prompt: 'PRESS THE NEW SHORTCUT', caps: null, lines: [HOW], buttons: KEYS }
    case 'holding': return { name, prompt: null, caps: { shortcut: held(recorder), struck: false, open: true }, lines: [HOW], buttons: KEYS }
    case 'refused': return {
      name, prompt: null, caps: { shortcut: pressed, struck: true, open: false }, buttons: KEYS,
      lines: recorder.problem === 'reserved' ? ['That one belongs to macOS. Try another.'] : ['That key belongs to the shell.', HOW],
    }
    case 'taken': {
      const owner = recorder.owner === null ? null : commandInfo(recorder.owner)
      return {
        name, prompt: null, caps: { shortcut: pressed, struck: false, open: false },
        lines: [
          `${label}  ${capsText(shortcutOf(row.command, settings))} > ${capsText(pressed)}`,
          owner === null ? '' : `${owner.label.toUpperCase()}  ${capsText(pressed)} > NONE`,
        ],
        buttons: [
          { id: 'move', key: null, text: 'MOVE IT', chosen: recorder.choice === 'move' },
          { id: 'leave', key: null, text: 'LEAVE IT', chosen: recorder.choice === 'leave' },
        ],
      }
    }
  }
}

export function restoreWords({ restore, settings, servers }: PanelState): DrawerWords | null {
  if (restore === null) return null
  return {
    name: 'Restore factory settings?', prompt: null, caps: null, lines: [restoreSummary(settings, servers)],
    buttons: [
      { id: 'keep', key: null, text: 'KEEP MINE', chosen: restore.choice === 'keep' },
      { id: 'restore', key: null, text: 'RESTORE', chosen: restore.choice === 'restore' },
    ],
  }
}

/** Letters of a server that a line of the narrowest drawer has room for. Its end says whose it is. */
const SERVER_COLS = 34
const endOf = (name: string): string => (name.length <= SERVER_COLS ? name : `…${name.slice(1 - SERVER_COLS)}`)

/** Before a server goes off the list of the trusted ones. */
export function askingWords({ picker, servers }: PanelState): DrawerWords | null {
  const asking = picker?.asking ?? null
  if (asking === null) return null
  const isAll = asking.server === 'all'
  const name = servers.find(({ id }) => id === asking.server)?.name ?? ''
  const button = (id: AskingState['choice'], text: string): DrawerButton => ({ id, key: null, text, chosen: asking.choice === id })
  return {
    name: isAll ? 'Remove all servers?' : `Remove ${name}?`, prompt: null, caps: null,
    lines: [isAll ? 'All of them have to ask again.' : `${endOf(name)} has to ask again.`],
    // The one that has the focus at first stands first.
    buttons: isAll ? [button('keep', 'KEEP THEM'), button('remove', 'REMOVE ALL')] : [button('remove', 'REMOVE IT'), button('keep', 'KEEP IT')],
  }
}

/** While the text of a key is written. Above these buttons stand the text and the switch for Return. */
export function writingWords({ picker }: PanelState): DrawerWords | null {
  const row = picker?.writing == null ? undefined : rowOf(picker.row)
  if (row === undefined) return null
  return {
    name: `Text of ${row.name.toLowerCase()}`, prompt: 'WRITE WHAT IT TYPES', caps: null, lines: [],
    buttons: [
      { id: 'set', key: 'RETURN', text: 'set it', chosen: false },
      { id: 'cancel', key: 'ESC', text: 'back', chosen: false },
    ],
  }
}

export const drawerWords = (state: PanelState): DrawerWords | null => recorderWords(state) ?? restoreWords(state) ?? askingWords(state) ?? writingWords(state)

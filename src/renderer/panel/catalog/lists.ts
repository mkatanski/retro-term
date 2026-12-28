import type { TrustedServer } from '@shared/api'
import { BUTTON_COMMANDS, isSameAction, type ButtonAction } from '@shared/buttons'
import { legendOf } from '@shared/button-legend'
import { COMMAND_GROUPS, COMMANDS } from '@shared/commands'
import type { ShellList } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { ButtonRow, ListRow } from './rows'
import { actionOf, baseName, dayText } from './values'
import { BUTTON_HELP, HELP, SERVERS_HELP, SHELL_HELP } from './words'

/** What choosing an entry does. */
export type EntryValue =
  | { readonly kind: 'action'; readonly action: ButtonAction }
  /** The text has to be written first. */
  | { readonly kind: 'text' }
  | { readonly kind: 'shell'; readonly path: string }
  /** Takes this server off the list, or all of them, after a question. */
  | { readonly kind: 'forget'; readonly server: number | 'all' }

/** One line of the list a row opens. */
export interface Entry {
  readonly value: EntryValue
  /** As drawn. */
  readonly label: string
  /** As read out. */
  readonly name: string
  /** What stands beside it: the legend a key would get, the path of a shell. */
  readonly detail: string
  /** Commands of one group stand together, as on KEYS. A shell that is gone stands apart. */
  readonly group: string
  readonly help: string
}

/** Main has not answered yet, or could not: every Mac has shells. */
const isUnknown = (shells: ShellList | null): shells is null => shells === null || shells.shells.length === 0

/** The chosen shell is not on this machine any more (SHELL-10). */
export const isShellGone = ({ shell }: Settings, shells: ShellList | null): boolean =>
  shell !== '' && !isUnknown(shells) && !shells.shells.some(({ path }) => path === shell)

const systemText = (word: string, shells: ShellList | null): string => {
  const name = baseName(shells?.system ?? '')
  return name === '' ? word : `${word} (${name})`
}

/** The shell as its row shows it: `SYSTEM (zsh)`, `fish`. */
export const shellText = ({ shell }: Settings, shells: ShellList | null): string => (shell === '' ? systemText('SYSTEM', shells) : baseName(shell))

function shellEntries(settings: Settings, shells: ShellList | null): Entry[] {
  const { shell } = settings
  const help = HELP.shell ?? ''
  const entry = (path: string, label: string, name: string, says: string, group = ''): Entry =>
    ({ value: { kind: 'shell', path }, label, name, detail: path, group, help: says })
  const known = isUnknown(shells) ? [] : shells.shells
  const listed = known.map(({ path, name, integrated }) => entry(path, name, `${name}, ${path}`, integrated ? help : SHELL_HELP.plain))
  const gone = isShellGone(settings, shells)
  const stray = shell !== '' && !known.some(({ path }) => path === shell)
    ? [entry(shell, baseName(shell), `${baseName(shell)}${gone ? ', gone' : ''}, ${shell}`, gone ? SHELL_HELP.gone : help, gone ? 'GONE' : '')]
    : []
  return [entry('', systemText('SYSTEM', shells), systemText('System', shells), help), ...listed, ...stray]
}

const COMMAND_ENTRIES: readonly Entry[] = COMMAND_GROUPS.flatMap((group) => BUTTON_COMMANDS.filter((command) => COMMANDS[command].group === group).map((command): Entry => {
  const { label } = COMMANDS[command]
  const action = { command }
  return { value: { kind: 'action', action }, label: label.toUpperCase(), name: label, detail: legendOf(action), group, help: BUTTON_HELP.command }
}))

const isText = (action: ButtonAction): boolean => action !== null && 'text' in action

function buttonEntries(row: ButtonRow, settings: Settings): Entry[] {
  const action = actionOf(row, settings)
  return [
    { value: { kind: 'action', action: null }, label: 'NOTHING', name: 'Nothing', detail: '', group: '', help: BUTTON_HELP.nothing },
    { value: { kind: 'text' }, label: 'A TEXT', name: 'A text', detail: isText(action) ? legendOf(action) : '', group: '', help: BUTTON_HELP.text },
    ...COMMAND_ENTRIES,
  ]
}

/** The servers with their days; behind them, apart, all at once. */
function serverEntries(servers: readonly TrustedServer[]): Entry[] {
  if (servers.length === 0) return []
  return [
    ...servers.map(({ id, name, since }): Entry => ({ value: { kind: 'forget', server: id }, label: name, name: `${name}, since ${dayText(since)}`, detail: dayText(since), group: '', help: SERVERS_HELP.entry })),
    { value: { kind: 'forget', server: 'all' }, label: 'ALL OF THEM', name: 'All of them', detail: '', group: '', help: SERVERS_HELP.all },
  ]
}

/** Everything the list of a row offers, from the top down. */
export function entriesOf(row: ListRow, settings: Settings, shells: ShellList | null, servers: readonly TrustedServer[] = []): readonly Entry[] {
  switch (row.key) {
    case 'shell': return shellEntries(settings, shells)
    case 'buttons': return buttonEntries(row, settings)
    case 'servers': return serverEntries(servers)
  }
}

/** The entry that says what the row is set to now; -1 for a list of which nothing is chosen. */
export function chosenEntry(row: ListRow, settings: Settings, shells: ShellList | null): number {
  if (row.key === 'servers') return -1
  const entries = entriesOf(row, settings, shells)
  if (row.key === 'shell') return entries.findIndex(({ value }) => value.kind === 'shell' && value.path === settings.shell)
  const action = actionOf(row, settings)
  if (isText(action)) return entries.findIndex(({ value }) => value.kind === 'text')
  return entries.findIndex(({ value }) => value.kind === 'action' && isSameAction(value.action, action))
}

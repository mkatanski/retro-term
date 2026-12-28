import { DEFAULT_BUTTONS } from '@shared/buttons'
import { COMMAND_IDS, COMMANDS, type CommandGroup, type CommandId } from '@shared/commands'
import { CALL_AFTER_SECONDS, CHASSIS_SIZES, EFFECT_LEVELS, FONT_SIZES, HISTORY_LINES, IDLE_MINUTES, OPTION_AS_ALT, PHOSPHOR_IDS, REMOTE_PROGRAMS, type Settings } from '@shared/settings'
import type { PanelAction } from '../types'
import { HELP, WORDS } from './words'

export const PAGE_IDS = ['picture', 'behaviour', 'typing', 'sound', 'calls', 'window', 'programs', 'buttons', 'keys', 'service'] as const
export type PageId = (typeof PAGE_IDS)[number]

type KeysOf<Value> = { [Key in keyof Settings]: Settings[Key] extends Value ? Key : never }[keyof Settings]
export type SwitchKey = KeysOf<boolean>
export type ChoiceKey = 'phosphor' | 'effects' | 'fontSize' | 'idleMinutes' | 'callAfter' | 'chassisSize' | 'optionAsAlt' | 'historyLines' | 'remotePrograms'
export type SliderKey = Exclude<KeysOf<number>, ChoiceKey>

export const FACT_IDS = ['version', 'electron', 'chrome', 'gpu', 'shell', 'uptime', 'channels'] as const
export type FactId = (typeof FACT_IDS)[number]

/** Why a row moves nothing at the moment. */
export type IdleReason = 'effects' | 'sound' | 'api'

interface RowBase {
  /** Stable name: it is what the state remembers. */
  readonly id: string
  readonly page: PageId
  /** Rows of one group stand together; a blank line may part groups. */
  readonly group: number
  /** As drawn, in capitals. */
  readonly label: string
  /** As read out, in sentence case. */
  readonly name: string
  readonly help: string
  /** Plain words that find also matches. */
  readonly words: readonly string[]
}

export interface SliderRow extends RowBase {
  readonly kind: 'slider'
  readonly key: SliderKey
  readonly idleWhen?: IdleReason
}

export interface ChoiceRow extends RowBase {
  readonly kind: 'choice'
  readonly key: ChoiceKey
  readonly values: readonly (string | number)[]
  /** As drawn. */
  readonly stops: readonly string[]
  /** As read out. */
  readonly stopNames: readonly string[]
  readonly idleWhen?: IdleReason
}

export interface SwitchRow extends RowBase {
  readonly kind: 'switch'
  readonly key: SwitchKey
  readonly idleWhen?: IdleReason
}

export interface ActionRow extends RowBase {
  readonly kind: 'action'
  readonly action: PanelAction | 'restore'
  readonly button: string
}

export interface ShortcutRow extends RowBase {
  readonly kind: 'shortcut'
  readonly command: CommandId
}

export interface InfoRow extends RowBase {
  readonly kind: 'info'
  readonly fact: FactId | 'key-state'
}

export interface ShellRow extends RowBase {
  readonly kind: 'list'
  readonly key: 'shell'
}

/** What a programmable key of the chassis does. */
export interface ButtonRow extends RowBase {
  readonly kind: 'list'
  readonly key: 'buttons'
  /** Its place in `buttons`: the key's number less one. */
  readonly index: number
}

/** The servers that are not asked about (REMOTE-25). No setting: main keeps them, and here they can only be taken off. */
export interface ServersRow extends RowBase {
  readonly kind: 'list'
  readonly key: 'servers'
}

/** A value out of a list too long for a scale: it opens in a drawer below the row. */
export type ListRow = ShellRow | ButtonRow | ServersRow

export type Row = SliderRow | ChoiceRow | SwitchRow | ActionRow | ShortcutRow | InfoRow | ListRow
export type RowKind = Row['kind']

type Place = readonly [page: PageId, group: number]
interface Text { readonly label: string, readonly name: string }

const text = (label: string, name: string): Text => ({ label, name })
const base = (id: string, [page, group]: Place, { label, name }: Text): RowBase =>
  ({ id, page, group, label, name, help: HELP[id] ?? '', words: WORDS[id] ?? [] })

const slider = (key: SliderKey, place: Place, names: Text, idleWhen?: IdleReason): SliderRow =>
  ({ ...base(key, place, names), kind: 'slider', key, ...(idleWhen === undefined ? {} : { idleWhen }) })
const toggle = (key: SwitchKey, place: Place, names: Text, idleWhen?: IdleReason): SwitchRow =>
  ({ ...base(key, place, names), kind: 'switch', key, ...(idleWhen === undefined ? {} : { idleWhen }) })
const choice = (key: ChoiceKey, place: Place, names: Text, values: readonly (string | number)[], stops: readonly string[], stopNames: readonly string[], idleWhen?: IdleReason): ChoiceRow =>
  ({ ...base(key, place, names), kind: 'choice', key, values, stops, stopNames, ...(idleWhen === undefined ? {} : { idleWhen }) })
const action = (id: string, place: Place, names: Text, act: ActionRow['action'], button: string): ActionRow =>
  ({ ...base(id, place, names), kind: 'action', action: act, button })
const fact = (about: InfoRow['fact'], place: Place, label: string, id: string = about): InfoRow =>
  ({ ...base(id, place, text(label, label.charAt(0) + label.slice(1).toLowerCase())), kind: 'info', fact: about, help: HELP.service ?? '' })

const hundredths = (share: number): number => Math.round(share * 100)
const percent = (size: number): number => hundredths(size / 25)
const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1)

export const keyRowId = (command: CommandId): string => `key:${command}`

export const buttonRowId = (index: number): string => `button-${index + 1}`

const buttonRow = (index: number): ButtonRow => ({
  id: buttonRowId(index), page: 'buttons', group: 0, label: `KEY ${index + 1}`, name: `Key ${index + 1}`, kind: 'list', key: 'buttons', index,
  help: HELP.button ?? '', words: WORDS.button ?? [],
})

const commandRow = (command: CommandId): ShortcutRow => {
  const { label, group } = COMMANDS[command]
  return {
    id: keyRowId(command), page: 'keys', group: 0, label: label.toUpperCase(), name: label, kind: 'shortcut', command,
    help: HELP.command ?? '', words: ['shortcut', group.toLowerCase()],
  }
}

/** Every row there is, page by page and top to bottom. */
export const ROWS: readonly Row[] = [
  choice('phosphor', ['picture', 0], text('PHOSPHOR', 'Phosphor'), PHOSPHOR_IDS, PHOSPHOR_IDS.map((id) => id.toUpperCase()), ['Color', 'Ice', 'Green', 'Amber', 'P7']),
  slider('brightness', ['picture', 0], text('BRIGHTNESS', 'Brightness')),
  slider('glow', ['picture', 0], text('GLOW', 'Glow'), 'effects'),
  slider('interference', ['picture', 0], text('INTERFERENCE', 'Interference'), 'effects'),
  choice('effects', ['picture', 1], text('EFFECTS', 'Effects'), EFFECT_LEVELS, EFFECT_LEVELS.map((level) => level.toUpperCase()), EFFECT_LEVELS.map(capital)),
  choice('fontSize', ['picture', 1], text('TEXT SIZE, PERCENT', 'Text size'), FONT_SIZES, FONT_SIZES.map((size) => String(percent(size))), FONT_SIZES.map((size) => `${percent(size)} %`)),
  toggle('ligatures', ['picture', 1], text('LIGATURES', 'Ligatures')),
  slider('burnIn', ['picture', 2], text('BURN-IN', 'Burn-in'), 'effects'),
  slider('glass', ['picture', 2], text('GLASS', 'Glass'), 'effects'),
  action('degauss', ['picture', 3], text('DEGAUSS', 'Degauss now'), 'degauss', 'NOW'),

  toggle('bootSequence', ['behaviour', 0], text('BOOT SEQUENCE', 'Boot sequence')),
  toggle('loadReaction', ['behaviour', 0], text('REACT TO LOAD', 'React to load')),
  toggle('slowScan', ['behaviour', 0], text('DRAW PICTURES SLOWLY', 'Draw pictures slowly')),
  choice('idleMinutes', ['behaviour', 1], text('RADAR AFTER, MINUTES', 'Radar after'), IDLE_MINUTES, ['NEVER', '1', '3', '5', '10', '30'], ['Never', '1 minute', '3 minutes', '5 minutes', '10 minutes', '30 minutes']),
  action('radar', ['behaviour', 1], text('RADAR', 'Show the radar now'), 'radar', 'SHOW NOW'),

  toggle('restoreChannels', ['behaviour', 2], text('CHANNELS COME BACK', 'Channels come back')),

  toggle('selectionKeys', ['typing', 0], text('Y COPIES SELECTION', 'Y copies the selection')),
  toggle('copyOnSelect', ['typing', 0], text('COPY ON SELECT', 'Copy on select')),
  toggle('confirmPaste', ['typing', 1], text('ASK BEFORE PASTING', 'Ask before pasting')),
  toggle('secureInput', ['typing', 1], text('GUARD PASSWORDS', 'Guard passwords')),
  choice('optionAsAlt', ['typing', 2], text('OPTION AS ALT', 'Option as Alt'), OPTION_AS_ALT, OPTION_AS_ALT.map((side) => side.toUpperCase()), ['Off', 'Left', 'Right', 'Both']),
  choice('historyLines', ['typing', 3], text('HISTORY, THOUSANDS', 'Lines of history'), HISTORY_LINES, HISTORY_LINES.map((lines) => String(lines / 1000)), HISTORY_LINES.map((lines) => `${lines.toLocaleString('en-US')} lines`)),

  toggle('sound', ['sound', 0], text('SOUND', 'Sound')),
  slider('volume', ['sound', 1], text('VOLUME', 'Volume'), 'sound'),
  slider('hum', ['sound', 1], text('MAINS HUM', 'Mains hum'), 'sound'),
  toggle('keyClicks', ['sound', 1], text('KEY CLICKS', 'Key clicks'), 'sound'),

  choice('callAfter', ['calls', 0], text('CALL AFTER', 'Call after'), CALL_AFTER_SECONDS, ['NEVER', '5S', '10S', '30S', '1M', '5M'], ['Never', '5 seconds', '10 seconds', '30 seconds', '1 minute', '5 minutes']),
  toggle('callPrograms', ['calls', 0], text('PROGRAMS MAY CALL', 'Programs may call')),
  toggle('callDock', ['calls', 1], text('SHOW IN THE DOCK', 'Show in the Dock')),

  { ...base('drop-down-key', ['window', 0], text('DROP-DOWN KEY', 'Drop-down key')), kind: 'shortcut', command: 'drop-down' },
  { ...base('key-state', ['window', 0], text('STATE OF THE KEY', 'State of the key')), kind: 'info', fact: 'key-state' },
  toggle('dropDownHides', ['window', 0], text('HIDE ON APP SWITCH', 'Hide on app switch')),
  choice('chassisSize', ['window', 1], text('CHASSIS, PERCENT', 'Chassis size'), CHASSIS_SIZES, CHASSIS_SIZES.map((size) => String(hundredths(size))), CHASSIS_SIZES.map((size) => `${hundredths(size)} %`)),
  toggle('compact', ['window', 1], text('COMPACT MONITOR', 'Compact monitor')),

  { ...base('shell', ['programs', 0], text('SHELL', 'Shell')), kind: 'list', key: 'shell' },
  toggle('confirmClose', ['programs', 1], text('ASK BEFORE CLOSING', 'Ask before closing')),
  toggle('clipboardWrite', ['programs', 2], text('PROGRAMS MAY COPY', 'Programs may copy')),
  toggle('pictureFiles', ['programs', 2], text('PICTURES FROM FILES', 'Pictures from files')),
  toggle('api', ['programs', 2], text('PROGRAM INTERFACE', 'Program interface')),
  choice('remotePrograms', ['programs', 2], text('REMOTE PROGRAMS', 'Remote programs'), REMOTE_PROGRAMS, ['ASK', 'TRUSTED', 'OFF'], ['Ask', 'Trusted', 'Off'], 'api'),
  { ...base('trusted-servers', ['programs', 2], text('TRUSTED SERVERS', 'Trusted servers')), kind: 'list', key: 'servers' },
  toggle('scripting', ['programs', 2], text('APPLESCRIPT', 'AppleScript')),

  ...DEFAULT_BUTTONS.map((_, index) => buttonRow(index)),

  ...COMMAND_IDS.map(commandRow),

  fact('version', ['service', 0], 'VERSION'),
  fact('electron', ['service', 0], 'ELECTRON'),
  fact('chrome', ['service', 0], 'CHROME'),
  fact('gpu', ['service', 0], 'GPU'),
  // What runs in the channel shown; the row SHELL of PROGRAMS says what the next one starts.
  fact('shell', ['service', 0], 'SHELL', 'shell-shown'),
  fact('uptime', ['service', 0], 'UPTIME'),
  fact('channels', ['service', 0], 'CHANNELS'),
  action('restore', ['service', 1], text('FACTORY SETTINGS', 'Restore factory settings'), 'restore', 'RESTORE'),
]

const BY_ID: ReadonlyMap<string, Row> = new Map(ROWS.map((row) => [row.id, row]))

export const rowOf = (id: string): Row | undefined => BY_ID.get(id)
export const rowsOfPage = (page: PageId): readonly Row[] => ROWS.filter((row) => row.page === page)

/** Drawn names of the pages, and those that are read out. */
export const PAGE_LABELS: Readonly<Record<PageId, string>> = {
  picture: 'PICTURE', behaviour: 'BEHAVIOUR', typing: 'TEXT & KEYS', sound: 'SOUND', calls: 'CALLS', window: 'WINDOW', programs: 'PROGRAMS', buttons: 'BUTTONS', keys: 'KEYS', service: 'SERVICE',
}
/** The names on the dial, where one word has to do: with their digits all ten fit into 104 columns. */
export const PAGE_STATIONS: Readonly<Record<PageId, string>> = { ...PAGE_LABELS, typing: 'TEXT' }
/** For a dial of 74 columns. */
export const PAGE_SHORT: Readonly<Record<PageId, string>> = { ...PAGE_STATIONS, behaviour: 'BEHAV', programs: 'PROG' }
/** For the narrowest dial, stamped as short as BRT and INT below the knobs: 37 letters fit into 55 columns. */
export const PAGE_STAMPS: Readonly<Record<PageId, string>> = {
  picture: 'PICT', behaviour: 'BEH', typing: 'TEXT', sound: 'SND', calls: 'CALL', window: 'WIN', programs: 'PROG', buttons: 'BTN', keys: 'KEYS', service: 'SERV',
}
export const pageName = (page: PageId): string => (page === 'typing' ? 'Text & Keys' : capital(page))

/** The group of a command's row on KEYS; null for every other row. */
export function commandGroup(id: string): CommandGroup | null {
  const row = BY_ID.get(id)
  return row?.kind === 'shortcut' && row.page === 'keys' ? COMMANDS[row.command].group : null
}

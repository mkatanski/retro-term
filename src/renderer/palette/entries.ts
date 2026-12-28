import { COMMAND_IDS, COMMANDS, resolveShortcuts, type CommandId, type Shortcuts } from '@shared/commands'
import { nameOf } from '@shared/button-legend'
import type { Settings } from '@shared/settings'
import { ariaShortcut, PAGE_SHORT, pageName, plusText, ROWS, spokenShortcut, valueText, type Row } from '../panel'
import { indexOf, type Searchable } from './match'

/** What choosing an entry does. */
export type Deed =
  | { readonly kind: 'command'; readonly command: CommandId }
  | { readonly kind: 'channel'; readonly number: number }
  /** Opens the settings on this row. */
  | { readonly kind: 'setting'; readonly row: string }

export interface PaletteEntry extends Searchable {
  /** Stable name: it is what is remembered. */
  readonly id: string
  readonly does: Deed
  /** Drawn in front of the label: which kind of thing it is, and from where. */
  readonly source: string
  readonly label: string
  /** Drawn at the right: a shortcut, a folder or a value. */
  readonly detail: string
  /** All of it, as it is read out. */
  readonly spoken: string
  /** The shortcut as `aria-keyshortcuts` spells it. */
  readonly keys: string | null
}

export interface ListedChannel {
  readonly number: number
  readonly title: string
  readonly shell: string
  readonly folder: string | null
}

/** Letters of a title or a folder. Both may come from a program (NFR-09). */
const LONGEST = 200

const sentence = (...parts: readonly string[]): string => parts.filter((part) => part !== '').join(', ')
const plain = (text: string): string[] => [...text.replace(/\p{Cc}/gu, ' ')]
const beginningOf = (text: string): string => plain(text).slice(0, LONGEST).join('')
const endOf = (text: string): string => {
  const letters = plain(text)
  return letters.length <= LONGEST ? letters.join('') : `…${letters.slice(1 - LONGEST).join('')}`
}

function channelEntry({ number, title, shell, folder }: ListedChannel): PaletteEntry {
  const label = beginningOf(title)
  const detail = endOf(folder ?? '')
  const name = `Channel ${number}`
  return {
    id: `channel:${number}`, does: { kind: 'channel', number }, source: `CH ${number}`, label, detail, spoken: sentence(name, label, detail), keys: null,
    index: indexOf([name, label], [shell, detail]), isLast: false,
  }
}

function commandEntry(command: CommandId, shortcut: string | null): PaletteEntry {
  const { label, group } = COMMANDS[command]
  return {
    id: `command:${command}`, does: { kind: 'command', command }, source: group, label: label.toUpperCase(),
    detail: shortcut === null ? '' : plusText(shortcut),
    spoken: sentence(label, shortcut === null ? '' : spokenShortcut(shortcut)),
    keys: shortcut === null ? null : ariaShortcut(shortcut),
    index: indexOf([label], [group]), isLast: false,
  }
}

interface Value {
  readonly drawn: string
  readonly spoken: string
}

function valueOf(row: Row, settings: Settings, shortcuts: Shortcuts): Value {
  switch (row.kind) {
    case 'shortcut': {
      const shortcut = shortcuts[row.command]
      return { drawn: plusText(shortcut), spoken: spokenShortcut(shortcut) }
    }
    case 'choice': return { drawn: valueText(row, settings), spoken: row.stopNames[row.values.indexOf(settings[row.key])] ?? '' }
    case 'switch': return { drawn: valueText(row, settings), spoken: settings[row.key] ? 'On' : 'Off' }
    case 'list': {
      // Main tells which servers are trusted, and only to the settings screen.
      if (row.key === 'servers') return { drawn: '', spoken: '' }
      const drawn = valueText(row, settings)
      return { drawn, spoken: row.key === 'buttons' ? nameOf(settings.buttons[row.index] ?? null) : drawn }
    }
    default: {
      const drawn = valueText(row, settings)
      return { drawn, spoken: drawn }
    }
  }
}

function settingEntry(row: Row, settings: Settings, shortcuts: Shortcuts): PaletteEntry {
  const { drawn, spoken } = valueOf(row, settings, shortcuts)
  return {
    id: `setting:${row.id}`, does: { kind: 'setting', row: row.id }, source: `SET ${PAGE_SHORT[row.page]}`, label: row.label, detail: drawn,
    spoken: sentence(row.name, `${pageName(row.page)} settings`, spoken), keys: null,
    // As on the settings screen, the value counts where it is a name.
    index: indexOf([row.name, row.label], ['settings', pageName(row.page), ...row.words, row.kind === 'list' ? drawn : '']),
    // Whoever writes the name of a command means the command.
    isLast: row.page === 'keys',
  }
}

const isSameChannel = (a: ListedChannel, b: ListedChannel | undefined): boolean =>
  a.number === b?.number && a.title === b.title && a.shell === b.shell && a.folder === b.folder

export type Catalogue = (settings: Settings, channels: readonly ListedChannel[]) => readonly PaletteEntry[]

/** Everything that can be chosen: the open channels, every command and every row of the settings (PAL-01). The same list while nothing has changed. */
export function createCatalogue(): Catalogue {
  let fixed: { readonly settings: Settings; readonly entries: readonly PaletteEntry[] } | null = null
  let made: { readonly settings: Settings; readonly channels: readonly ListedChannel[]; readonly entries: readonly PaletteEntry[] } | null = null

  const fixedOf = (settings: Settings): readonly PaletteEntry[] => {
    if (fixed?.settings === settings) return fixed.entries
    const shortcuts = resolveShortcuts(settings.shortcuts)
    const entries = [...COMMAND_IDS.map((id) => commandEntry(id, shortcuts[id])), ...ROWS.map((row) => settingEntry(row, settings, shortcuts))]
    fixed = { settings, entries }
    return entries
  }
  const isListed = (channels: readonly ListedChannel[], before: readonly ListedChannel[]): boolean =>
    channels.length === before.length && channels.every((channel, index) => isSameChannel(channel, before[index]))

  return (settings, channels) => {
    if (made?.settings === settings && isListed(channels, made.channels)) return made.entries
    const entries = [...channels.map(channelEntry), ...fixedOf(settings)]
    // Copies: a channel is the same object while its title and folder change.
    made = { settings, channels: channels.map(({ number, title, shell, folder }) => ({ number, title, shell, folder })), entries }
    return entries
  }
}

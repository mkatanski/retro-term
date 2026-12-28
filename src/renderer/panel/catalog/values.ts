import type { TrustedServer } from '@shared/api'
import { isSameAction, type ButtonAction } from '@shared/buttons'
import { COMMANDS, resolveShortcuts, type CommandId } from '@shared/commands'
import type { DropDownState } from '@shared/ipc'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import type { PanelFacts } from '../types'
import { capsText } from './caps'
import { ROWS, type ButtonRow, type ChoiceRow, type IdleReason, type InfoRow, type Row, type ShortcutRow, type SliderRow } from './rows'

/** A slider's value as it is shown and typed: 0..100. */
export const sliderValue = (row: SliderRow, settings: Settings): number => Math.round(settings[row.key] * 100)
/** Index of the chosen stop; -1 never happens with sanitised settings. */
export const choiceIndex = (row: ChoiceRow, settings: Settings): number => row.values.indexOf(settings[row.key])
export const shortcutOf = (command: CommandId, settings: Settings): string | null => resolveShortcuts(settings.shortcuts)[command]
export const actionOf = (row: ButtonRow, settings: Settings): ButtonAction => settings.buttons[row.index] ?? null
export const factoryShortcut = (command: CommandId): string | null => COMMANDS[command].shortcut

/** Why the row moves nothing right now, or null. */
export function idleReason(row: Row, settings: Settings): IdleReason | null {
  if (!('idleWhen' in row)) return null
  if (row.idleWhen === 'effects' && settings.effects === 'off') return 'effects'
  if (row.idleWhen === 'sound' && !settings.sound) return 'sound'
  if (row.idleWhen === 'api' && !settings.api) return 'api'
  return null
}

/** Main tells them; nobody who only knows the settings does. */
type Servers = readonly TrustedServer[]

/** `servers`: those that are trusted. The factory trusts nobody. */
export function isChanged(row: Row, settings: Settings, servers: Servers = []): boolean {
  switch (row.kind) {
    case 'slider': return sliderValue(row, settings) !== sliderValue(row, DEFAULT_SETTINGS)
    case 'choice':
    case 'switch': return settings[row.key] !== DEFAULT_SETTINGS[row.key]
    case 'shortcut': return shortcutOf(row.command, settings) !== factoryShortcut(row.command)
    case 'list':
      if (row.key === 'servers') return servers.length > 0
      return row.key === 'shell' ? settings.shell !== DEFAULT_SETTINGS.shell : !isSameAction(actionOf(row, settings), actionOf(row, DEFAULT_SETTINGS))
    default: return false
  }
}

const onOff = (on: boolean): string => (on ? 'ON' : 'OFF')

/** Letters of a key's text that a sentence or a list has room for. */
const QUOTED = 20

/** What a key does: `DEGAUSS`, `"git status" RETURN`, `NOTHING`. Capitals name a command, quotes hold a text as it is spelled. */
export function actionText(action: ButtonAction, room = QUOTED): string {
  if (action === null) return 'NOTHING'
  if ('command' in action) return COMMANDS[action.command].label.toUpperCase()
  const text = action.text.length <= room ? action.text : `${action.text.slice(0, room - 1)}…`
  return `"${text}"${action.run ? ' RETURN' : ''}`
}

/** The last part of a path, spelled as it is: capitals would name another file. */
export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

const count = (amount: number, word: string): string => `${amount} ${word}${amount === 1 ? '' : 's'}`

/** `2 SERVERS`, `NONE`. */
export const serversText = (servers: Servers): string => (servers.length === 0 ? 'NONE' : count(servers.length, 'server').toUpperCase())

/** The value as the screen words it: `72`, `AMBER`, `ON`, `CMD SHIFT D`. */
export function valueText(row: Row, settings: Settings, servers: Servers = []): string {
  switch (row.kind) {
    case 'slider': return String(sliderValue(row, settings))
    case 'choice': return row.stops[choiceIndex(row, settings)] ?? ''
    case 'switch': return onOff(settings[row.key])
    case 'shortcut': return capsText(shortcutOf(row.command, settings))
    case 'list':
      if (row.key === 'servers') return serversText(servers)
      return row.key === 'buttons' ? actionText(actionOf(row, settings)) : settings.shell === '' ? 'SYSTEM' : baseName(settings.shell)
    default: return ''
  }
}

export const factoryText = (row: Row): string =>
  row.kind === 'shortcut' ? capsText(factoryShortcut(row.command)) : valueText(row, DEFAULT_SETTINGS)

/** The keys of the chassis with another meaning for one of them. */
export const withAction = ({ buttons }: Settings, { index }: ButtonRow, action: ButtonAction): Partial<Settings> =>
  ({ buttons: buttons.map((other, at) => (at === index ? action : other)) })

/** What brings a row back to the factory; null where there is nothing to bring back. */
export function factoryPatch(row: Row, settings: Settings): Partial<Settings> | null {
  switch (row.kind) {
    case 'slider':
    case 'choice':
    case 'switch': return { [row.key]: DEFAULT_SETTINGS[row.key] }
    case 'list':
      if (row.key === 'servers') return null
      return row.key === 'shell' ? { shell: DEFAULT_SETTINGS.shell } : withAction(settings, row, actionOf(row, DEFAULT_SETTINGS))
    default: return null
  }
}

export interface Change {
  readonly row: Row
  readonly from: string
  readonly to: string
}

const isCommandRow = (row: Row): row is ShortcutRow => row.kind === 'shortcut' && row.page === 'keys'

/** Everything that differs from the factory, in the order of the pages. Each shortcut counts once, as its command. */
export function changesOf(settings: Settings, servers: Servers = []): Change[] {
  return ROWS
    .filter((row) => (row.kind === 'shortcut' ? isCommandRow(row) : true) && isChanged(row, settings, servers))
    .map((row) => ({ row, from: valueText(row, settings, servers), to: factoryText(row) }))
}

/** `Puts 4 settings and 1 shortcut back.`, `Puts 4 settings, 1 shortcut back. 2 servers go.` */
export function restoreSummary(settings: Settings, servers: Servers = []): string {
  const changes = changesOf(settings)
  const shortcuts = changes.filter(({ row }) => row.kind === 'shortcut').length
  const parts = [changes.length - shortcuts > 0 ? count(changes.length - shortcuts, 'setting') : '', shortcuts > 0 ? count(shortcuts, 'shortcut') : ''].filter((part) => part !== '')
  if (servers.length === 0) return `Puts ${parts.join(' and ')} back.`
  const gone = `${count(servers.length, 'server')} ${servers.length === 1 ? 'goes' : 'go'}.`
  return parts.length === 0 ? gone : `Puts ${parts.join(', ')} back. ${gone}`
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const
/** `28 DEC 2026` for 2026-12-28. */
export function dayText(day: string): string {
  const [year = '', month = '', date = ''] = day.split('-')
  return `${Number(date)} ${MONTHS[Number(month) - 1] ?? month} ${year}`
}

export function uptimeText(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60))
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
  if (days > 0) return `${days} D ${hours} H ${rest} MIN`
  return hours > 0 ? `${hours} H ${rest} MIN` : `${rest} MIN`
}

/** What the panel knows besides the settings. */
export interface Machine {
  readonly facts: PanelFacts
  readonly dropDown: DropDownState
  /** Seconds since the app started. */
  readonly uptime: number
}

export function factText(row: InfoRow, { facts, dropDown, uptime }: Machine): string {
  switch (row.fact) {
    case 'version': return `RETRO-TERM ${facts.version}`.toUpperCase()
    case 'electron': return facts.electron.toUpperCase()
    case 'chrome': return facts.chrome.toUpperCase()
    case 'gpu': return facts.gpu.toUpperCase()
    // A path is spelled as it is: capitals would name another file.
    case 'shell': return facts.shell
    case 'uptime': return uptimeText(uptime)
    case 'channels': return `${facts.openChannels} OF 8 OPEN`
    case 'key-state': return dropDown.toUpperCase()
  }
}

/** The lines Return copies from SERVICE. */
export function factLines(machine: Machine): string {
  return ROWS.flatMap((row) => (row.kind === 'info' && row.page === 'service' ? [`${row.label}: ${factText(row, machine)}`] : [])).join('\n')
}

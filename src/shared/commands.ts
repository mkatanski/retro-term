import { acceleratorProblem, parseAccelerator } from './accelerator'

/** Channels a monitor can hold, numbered from 1. */
export const MAX_CHANNELS = 8

export const COMMAND_GROUPS = ['EDIT', 'CHANNELS', 'MONITOR', 'VIEW', 'WINDOW'] as const
export type CommandGroup = (typeof COMMAND_GROUPS)[number]

/** Who carries a command out: the page, the main process, or the main process even when another app is in front. */
export type CommandScope = 'page' | 'window' | 'global'

interface CommandShape {
  /** As the menu writes it. */
  readonly label: string
  readonly group: CommandGroup
  readonly scope: CommandScope
  /** Canonical accelerator, or null for none. */
  readonly shortcut: string | null
}

/** Every command there is, in the order in which the menu and the settings screen list them. */
export const COMMANDS = {
  copy: { label: 'Copy', group: 'EDIT', scope: 'page', shortcut: 'Cmd+C' },
  paste: { label: 'Paste', group: 'EDIT', scope: 'page', shortcut: 'Cmd+V' },
  'select-all': { label: 'Select All', group: 'EDIT', scope: 'page', shortcut: 'Cmd+A' },
  clear: { label: 'Clear', group: 'EDIT', scope: 'page', shortcut: 'Cmd+K' },
  find: { label: 'Find', group: 'EDIT', scope: 'page', shortcut: 'Cmd+F' },
  'find-next': { label: 'Find Next', group: 'EDIT', scope: 'page', shortcut: 'Cmd+G' },
  'find-previous': { label: 'Find Previous', group: 'EDIT', scope: 'page', shortcut: 'Cmd+Shift+G' },
  'copy-mode': { label: 'Copy Mode', group: 'EDIT', scope: 'page', shortcut: 'Cmd+Shift+C' },
  'select-output': { label: 'Select Output', group: 'EDIT', scope: 'page', shortcut: 'Cmd+Shift+O' },
  'prompt-previous': { label: 'Previous Prompt', group: 'EDIT', scope: 'page', shortcut: 'Cmd+Up' },
  'prompt-next': { label: 'Next Prompt', group: 'EDIT', scope: 'page', shortcut: 'Cmd+Down' },
  'channel-new': { label: 'New Channel', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+T' },
  'channel-close': { label: 'Close Channel', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+W' },
  'channel-undo-close': { label: 'Reopen Channel', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Shift+T' },
  'channel-next': { label: 'Next Channel', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Shift+]' },
  'channel-previous': { label: 'Previous Channel', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Shift+[' },
  'channel-calling': { label: 'Answer Call', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+J' },
  'channel-1': { label: 'Channel 1', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Alt+1' },
  'channel-2': { label: 'Channel 2', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Alt+2' },
  'channel-3': { label: 'Channel 3', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Alt+3' },
  'channel-4': { label: 'Channel 4', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Alt+4' },
  'channel-5': { label: 'Channel 5', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Alt+5' },
  'channel-6': { label: 'Channel 6', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Alt+6' },
  'channel-7': { label: 'Channel 7', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Alt+7' },
  'channel-8': { label: 'Channel 8', group: 'CHANNELS', scope: 'page', shortcut: 'Cmd+Alt+8' },
  settings: { label: 'Settings', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+,' },
  'phosphor-color': { label: 'Color', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+1' },
  'phosphor-ice': { label: 'Ice', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+2' },
  'phosphor-green': { label: 'Green', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+3' },
  'phosphor-amber': { label: 'Amber', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+4' },
  'phosphor-p7': { label: 'P7', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+5' },
  'cycle-effects': { label: 'Next Effect Level', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+Shift+E' },
  degauss: { label: 'Degauss', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+Shift+D' },
  'toggle-sound': { label: 'Sound', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+Shift+S' },
  'toggle-boot-sequence': { label: 'Boot Sequence', group: 'MONITOR', scope: 'page', shortcut: null },
  'secure-input': { label: 'Secure Keyboard Entry', group: 'MONITOR', scope: 'page', shortcut: null },
  'take-back': { label: 'Take Monitor Back', group: 'MONITOR', scope: 'page', shortcut: null },
  radar: { label: 'Process Radar', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+Shift+R' },
  'focus-controls': { label: 'Focus Controls', group: 'MONITOR', scope: 'page', shortcut: 'Cmd+Shift+K' },
  'button-1': { label: 'Press Key 1', group: 'MONITOR', scope: 'page', shortcut: 'Ctrl+Alt+1' },
  'button-2': { label: 'Press Key 2', group: 'MONITOR', scope: 'page', shortcut: 'Ctrl+Alt+2' },
  'button-3': { label: 'Press Key 3', group: 'MONITOR', scope: 'page', shortcut: 'Ctrl+Alt+3' },
  'button-4': { label: 'Press Key 4', group: 'MONITOR', scope: 'page', shortcut: 'Ctrl+Alt+4' },
  'button-5': { label: 'Press Key 5', group: 'MONITOR', scope: 'page', shortcut: 'Ctrl+Alt+5' },
  palette: { label: 'Command Palette', group: 'VIEW', scope: 'page', shortcut: 'Cmd+Shift+P' },
  'zoom-in': { label: 'Zoom In', group: 'VIEW', scope: 'page', shortcut: 'Cmd+=' },
  'zoom-out': { label: 'Zoom Out', group: 'VIEW', scope: 'page', shortcut: 'Cmd+-' },
  'zoom-reset': { label: 'Actual Size', group: 'VIEW', scope: 'page', shortcut: 'Cmd+0' },
  'toggle-compact': { label: 'Compact Monitor', group: 'VIEW', scope: 'page', shortcut: 'Cmd+Shift+M' },
  'drop-down': { label: 'Drop Down From Anywhere', group: 'WINDOW', scope: 'global', shortcut: 'Ctrl+Alt+T' },
  'full-screen': { label: 'Full Screen', group: 'WINDOW', scope: 'window', shortcut: 'Cmd+Ctrl+F' },
  'window-zoom': { label: 'Zoom Window', group: 'WINDOW', scope: 'window', shortcut: null },
  minimize: { label: 'Minimize', group: 'WINDOW', scope: 'window', shortcut: 'Cmd+M' },
  close: { label: 'Close Window', group: 'WINDOW', scope: 'window', shortcut: 'Cmd+Shift+W' },
} as const satisfies Readonly<Record<string, CommandShape>>

export type CommandId = keyof typeof COMMANDS
type InScope<Scope extends CommandScope> = { [Id in CommandId]: (typeof COMMANDS)[Id]['scope'] extends Scope ? Id : never }[CommandId]
/** Commands main sends to the page. */
export type MenuCommand = InScope<'page'>

export interface Command extends CommandShape {
  readonly id: CommandId
}

export const COMMAND_IDS = Object.keys(COMMANDS) as CommandId[]
export const commandInfo = (id: CommandId): Command => ({ id, ...COMMANDS[id] })

export const isCommandId = (value: unknown): value is CommandId => typeof value === 'string' && Object.hasOwn(COMMANDS, value)
export const isMenuCommand = (value: unknown): value is MenuCommand => isCommandId(value) && COMMANDS[value].scope === 'page'

/** What the user changed: another accelerator, or null for none. Everything else has its default. */
export type ShortcutOverrides = Readonly<Partial<Record<CommandId, string | null>>>
export type Shortcuts = Readonly<Record<CommandId, string | null>>

/** The shortcuts in force. Two commands never share one: the command listed first keeps it. */
export function resolveShortcuts(overrides: ShortcutOverrides): Shortcuts {
  const wanted = COMMAND_IDS.map((id) => {
    const override = overrides[id]
    return { id, own: override !== undefined, shortcut: override === undefined ? COMMANDS[id].shortcut : override }
  })
  // A shortcut the user chose wins against another command's default.
  const taken = new Set<string>()
  const result: Partial<Record<CommandId, string | null>> = {}
  for (const { id, shortcut } of [...wanted.filter(({ own }) => own), ...wanted.filter(({ own }) => !own)]) {
    const free = shortcut !== null && !taken.has(shortcut)
    if (free) taken.add(shortcut)
    result[id] = free ? shortcut : null
  }
  return result as Shortcuts
}

/** The command that has this accelerator now, if any. */
export function commandWith(accelerator: string, overrides: ShortcutOverrides): CommandId | null {
  const shortcuts = resolveShortcuts(overrides)
  return COMMAND_IDS.find((id) => shortcuts[id] === accelerator) ?? null
}

/** Gives a command another accelerator. Whoever had it before has none afterwards. */
export function assignShortcut(overrides: ShortcutOverrides, id: CommandId, accelerator: string | null): ShortcutOverrides {
  const owner = accelerator === null ? null : commandWith(accelerator, overrides)
  return tidy({ ...overrides, ...(owner !== null && owner !== id ? { [owner]: null } : {}), [id]: accelerator })
}

/** Back to the default, which it takes from whoever has it now. */
export const resetShortcut = (overrides: ShortcutOverrides, id: CommandId): ShortcutOverrides =>
  assignShortcut(overrides, id, COMMANDS[id].shortcut)

/** An override that says the same as the default is none. */
function tidy(overrides: ShortcutOverrides): ShortcutOverrides {
  return Object.fromEntries(Object.entries(overrides).filter(([id, shortcut]) => isCommandId(id) && shortcut !== COMMANDS[id].shortcut))
}

/** Returns `base` itself when nothing changes, so that settings can be compared by identity. */
export function sanitizeShortcuts(value: unknown, base: ShortcutOverrides): ShortcutOverrides {
  if (value === base || typeof value !== 'object' || value === null || Array.isArray(value)) return base
  const entries: [CommandId, string | null][] = []
  for (const [id, wanted] of Object.entries(value)) {
    if (!isCommandId(id)) continue
    const shortcut = wanted === null ? null : parseAccelerator(wanted)
    if (wanted !== null && (shortcut === null || acceleratorProblem(shortcut) !== null)) continue
    entries.push([id, shortcut])
  }
  const next = tidy(Object.fromEntries(entries))
  const same = Object.keys(next).length === Object.keys(base).length && COMMAND_IDS.every((id) => next[id] === base[id])
  return same ? base : next
}

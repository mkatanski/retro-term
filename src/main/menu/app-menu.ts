import { COMMAND_IDS, commandInfo, isMenuCommand, resolveShortcuts, type CommandId, type MenuCommand } from '@shared/commands'
import type { WindowCommand } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { MenuItemConstructorOptions } from 'electron'

export interface MenuOptions {
  readonly appName: string
  /** Adds reload and the developer tools. */
  readonly developer: boolean
  readonly settings: Settings
  /** Secure keyboard entry is on by hand (SEC-03), which is no setting. */
  readonly secureByHand: boolean
  readonly onCommand: (command: MenuCommand) => void
  readonly onWindowCommand: (command: WindowCommand) => void
}

/** Menu items with a tick, and whether they have it. */
export function checkedCommands(settings: Settings, secureByHand: boolean): ReadonlyMap<MenuCommand, boolean> {
  return new Map([
    ['phosphor-color', settings.phosphor === 'color'],
    ['phosphor-ice', settings.phosphor === 'ice'],
    ['phosphor-green', settings.phosphor === 'green'],
    ['phosphor-amber', settings.phosphor === 'amber'],
    ['phosphor-p7', settings.phosphor === 'p7'],
    ['toggle-sound', settings.sound],
    ['toggle-boot-sequence', settings.bootSequence],
    ['toggle-compact', settings.compact],
    ['secure-input', secureByHand],
  ])
}

interface TickableItem {
  readonly type: string
  checked: boolean
}

/** Shows what is switched on in a menu that is already in use. */
export function updateTicks(getItem: (id: string) => TickableItem | null, settings: Settings, secureByHand: boolean): void {
  for (const [id, checked] of checkedCommands(settings, secureByHand)) {
    const item = getItem(id)
    // Writing any value to a radio item selects it, and selecting one clears the others.
    if (item !== null && (checked || item.type !== 'radio')) item.checked = checked
  }
}

const SEPARATOR: MenuItemConstructorOptions = { type: 'separator' }

/**
 * The application menu. Item ids are the commands they send. Copy, paste and select all are commands
 * too: Electron's roles would act on the page, which holds no text the user can see.
 */
export function createMenuTemplate(options: MenuOptions): MenuItemConstructorOptions[] {
  const { appName, developer, settings, secureByHand, onCommand, onWindowCommand } = options
  const checked = checkedCommands(settings, secureByHand)
  const shortcuts = resolveShortcuts(settings.shortcuts)

  const run = (id: CommandId): void => {
    if (isMenuCommand(id)) onCommand(id)
    else onWindowCommand(id)
  }
  const item = (id: CommandId, label: string = commandInfo(id).label): MenuItemConstructorOptions => {
    const accelerator = shortcuts[id]
    const tick = isMenuCommand(id) ? checked.get(id) : undefined
    return {
      id,
      label,
      ...(accelerator === null ? {} : { accelerator }),
      ...(tick === undefined ? {} : { type: id.startsWith('phosphor-') ? 'radio' : 'checkbox', checked: tick }),
      click: () => {
        run(id)
      },
    }
  }
  const channels = COMMAND_IDS.filter((id) => /^channel-\d$/.test(id))
  const buttons = COMMAND_IDS.filter((id) => id.startsWith('button-'))

  return [
    {
      label: appName,
      submenu: [
        { role: 'about' },
        SEPARATOR,
        item('settings', 'Settings…'),
        SEPARATOR,
        { role: 'services' },
        SEPARATOR,
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        SEPARATOR,
        { id: 'quit', role: 'quit', accelerator: 'Cmd+Q' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        item('copy'), item('paste'), item('select-all'), SEPARATOR,
        item('find'), item('find-next'), item('find-previous'), SEPARATOR,
        item('copy-mode'), item('select-output'), SEPARATOR,
        item('prompt-previous'), item('prompt-next'), SEPARATOR,
        item('clear'),
      ],
    },
    {
      label: 'View',
      submenu: [
        item('palette'),
        SEPARATOR,
        item('zoom-in'),
        item('zoom-out'),
        item('zoom-reset'),
        SEPARATOR,
        item('toggle-compact'),
        ...(developer ? [SEPARATOR, { role: 'reload' } as const, { role: 'toggleDevTools' } as const] : []),
      ],
    },
    {
      label: 'Channel',
      submenu: [
        item('channel-new'),
        item('channel-close'),
        item('channel-undo-close'),
        SEPARATOR,
        item('channel-next'),
        item('channel-previous'),
        item('channel-calling'),
        SEPARATOR,
        ...channels.map((id) => item(id)),
      ],
    },
    {
      label: 'Monitor',
      submenu: [
        item('phosphor-color'),
        item('phosphor-ice'),
        item('phosphor-green'),
        item('phosphor-amber'),
        item('phosphor-p7'),
        SEPARATOR,
        item('cycle-effects'),
        item('degauss'),
        item('radar'),
        SEPARATOR,
        item('toggle-sound'),
        item('toggle-boot-sequence'),
        SEPARATOR,
        item('secure-input'),
        item('take-back'),
        item('focus-controls'),
        ...buttons.map((id) => item(id)),
      ],
    },
    { label: 'Window', submenu: [item('minimize'), item('window-zoom'), item('full-screen'), item('drop-down'), SEPARATOR, item('close')] },
  ]
}

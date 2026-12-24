import type { MenuCommand, WindowCommand } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { MenuItemConstructorOptions } from 'electron'

export interface MenuOptions {
  readonly appName: string
  /** Adds reload and the developer tools. */
  readonly developer: boolean
  readonly settings: Settings
  readonly onCommand: (command: MenuCommand) => void
  readonly onWindowCommand: (command: WindowCommand) => void
}

/** Menu items with a tick, and whether they have it. */
export function checkedCommands(settings: Settings): ReadonlyMap<MenuCommand, boolean> {
  return new Map([
    ['phosphor-color', settings.phosphor === 'color'],
    ['phosphor-ice', settings.phosphor === 'ice'],
    ['phosphor-green', settings.phosphor === 'green'],
    ['phosphor-amber', settings.phosphor === 'amber'],
    ['toggle-sound', settings.sound],
    ['toggle-boot-sequence', settings.bootSequence],
  ])
}

interface TickableItem {
  readonly type: string
  checked: boolean
}

/** Shows the settings in a menu that is already in use. */
export function updateTicks(getItem: (id: string) => TickableItem | null, settings: Settings): void {
  for (const [id, checked] of checkedCommands(settings)) {
    const item = getItem(id)
    // Writing any value to a radio item selects it, and selecting one clears the others.
    if (item !== null && (checked || item.type !== 'radio')) item.checked = checked
  }
}

/**
 * The application menu. Item ids are the commands they send. Copy, paste and select all are commands
 * too: Electron's roles would act on the page, which holds no text the user can see.
 */
export function createMenuTemplate(options: MenuOptions): MenuItemConstructorOptions[] {
  const { appName, developer, settings, onCommand, onWindowCommand } = options
  const checked = checkedCommands(settings)

  const command = (id: MenuCommand, label: string, accelerator?: string): MenuItemConstructorOptions => ({
    id,
    label,
    ...(accelerator === undefined ? {} : { accelerator }),
    click: () => {
      onCommand(id)
    },
  })
  const toggle = (id: MenuCommand, label: string, accelerator?: string): MenuItemConstructorOptions => ({
    ...command(id, label, accelerator),
    type: 'checkbox',
    checked: checked.get(id) ?? false,
  })
  const choice = (id: MenuCommand, label: string, accelerator: string): MenuItemConstructorOptions => ({
    ...toggle(id, label, accelerator),
    type: 'radio',
  })
  const windowCommand = (id: WindowCommand, label: string, accelerator: string): MenuItemConstructorOptions => ({
    id,
    label,
    accelerator,
    click: () => {
      onWindowCommand(id)
    },
  })
  const separator: MenuItemConstructorOptions = { type: 'separator' }

  return [
    {
      label: appName,
      submenu: [
        { role: 'about' },
        separator,
        { role: 'services' },
        separator,
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        separator,
        { id: 'quit', role: 'quit', accelerator: 'Cmd+Q' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        command('copy', 'Copy', 'Cmd+C'),
        command('paste', 'Paste', 'Cmd+V'),
        command('select-all', 'Select All', 'Cmd+A'),
        separator,
        command('clear', 'Clear', 'Cmd+K'),
      ],
    },
    {
      label: 'View',
      submenu: [
        command('zoom-in', 'Zoom In', 'Cmd+='),
        command('zoom-out', 'Zoom Out', 'Cmd+-'),
        command('zoom-reset', 'Actual Size', 'Cmd+0'),
        ...(developer ? [separator, { role: 'reload' } as const, { role: 'toggleDevTools' } as const] : []),
      ],
    },
    {
      label: 'Monitor',
      submenu: [
        choice('phosphor-color', 'Color', 'Cmd+1'),
        choice('phosphor-ice', 'Ice', 'Cmd+2'),
        choice('phosphor-green', 'Green', 'Cmd+3'),
        choice('phosphor-amber', 'Amber', 'Cmd+4'),
        separator,
        command('cycle-effects', 'Next Effect Level', 'Cmd+Shift+E'),
        toggle('toggle-sound', 'Sound', 'Cmd+Shift+S'),
        toggle('toggle-boot-sequence', 'Boot Sequence'),
        separator,
        command('focus-controls', 'Focus Controls', 'Cmd+Shift+K'),
      ],
    },
    {
      label: 'Window',
      submenu: [windowCommand('minimize', 'Minimize', 'Cmd+M'), windowCommand('close', 'Close', 'Cmd+W')],
    },
  ]
}

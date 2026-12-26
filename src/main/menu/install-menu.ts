import type { MenuCommand } from '@shared/commands'
import { Menu } from 'electron'
import type { SettingsStore } from '../settings/settings-store'
import { createMenuTemplate, updateTicks, type MenuOptions } from './app-menu'

export type InstallMenuOptions = Pick<MenuOptions, 'developer' | 'onCommand' | 'onWindowCommand'> & {
  readonly settings: SettingsStore
  readonly isSecureByHand: () => boolean
}

export interface InstalledMenu {
  /** Something with a tick has changed that is no setting. */
  readonly showTicks: () => void
}

/** The menu carries the shortcuts, and Electron cannot change the one of an item, so new shortcuts need a new menu. */
export function installMenu({ settings, isSecureByHand, onCommand, ...options }: InstallMenuOptions): InstalledMenu {
  const build = (): Menu =>
    Menu.buildFromTemplate(
      createMenuTemplate({
        ...options,
        appName: 'Retro-Term',
        settings: settings.get(),
        secureByHand: isSecureByHand(),
        onCommand: (command: MenuCommand) => {
          // Electron has already flipped the tick, but the renderer decides whether the setting changes.
          showTicks()
          onCommand(command)
        },
      }),
    )
  let { shortcuts } = settings.get()
  let menu = build()
  const showTicks = (): void => {
    updateTicks((id) => menu.getMenuItemById(id), settings.get(), isSecureByHand())
  }
  settings.onChange(() => {
    const next = settings.get()
    if (next.shortcuts === shortcuts) {
      showTicks()
      return
    }
    ;({ shortcuts } = next)
    menu = build()
    Menu.setApplicationMenu(menu)
  })
  Menu.setApplicationMenu(menu)
  return { showTicks }
}

import type { MenuCommand } from '@shared/commands'
import { Menu } from 'electron'
import type { SettingsStore } from '../settings/settings-store'
import { createMenuTemplate, updateTicks, type MenuOptions } from './app-menu'

export type InstallMenuOptions = Pick<MenuOptions, 'developer' | 'onCommand' | 'onWindowCommand' | 'onDropDown'> & { readonly settings: SettingsStore }

/** The menu carries the shortcuts, and Electron cannot change the one of an item, so new shortcuts need a new menu. */
export function installMenu({ settings, onCommand, ...options }: InstallMenuOptions): void {
  const build = (): Menu =>
    Menu.buildFromTemplate(
      createMenuTemplate({
        ...options,
        appName: 'Retro-Term',
        settings: settings.get(),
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
    updateTicks((id) => menu.getMenuItemById(id), settings.get())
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
}

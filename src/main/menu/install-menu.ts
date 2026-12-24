import type { MenuCommand } from '@shared/ipc'
import { Menu } from 'electron'
import type { SettingsStore } from '../settings/settings-store'
import { createMenuTemplate, updateTicks, type MenuOptions } from './app-menu'

export type InstallMenuOptions = Pick<MenuOptions, 'developer' | 'onCommand' | 'onWindowCommand'> & { readonly settings: SettingsStore }

export function installMenu({ settings, onCommand, ...options }: InstallMenuOptions): void {
  const menu = Menu.buildFromTemplate(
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
  const showTicks = (): void => {
    updateTicks((id) => menu.getMenuItemById(id), settings.get())
  }
  settings.onChange(showTicks)
  Menu.setApplicationMenu(menu)
}

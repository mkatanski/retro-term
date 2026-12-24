import { MENU_COMMANDS, type MenuCommand, type WindowCommand } from '@shared/ipc'
import { DEFAULT_SETTINGS } from '@shared/settings'
import type { MenuItemConstructorOptions } from 'electron'
import { describe, expect, it } from 'vitest'
import { checkedCommands, createMenuTemplate, updateTicks } from './app-menu'

function setup(developer = false) {
  const commands: (MenuCommand | WindowCommand)[] = []
  const template = createMenuTemplate({
    appName: 'Retro-Term',
    developer,
    settings: DEFAULT_SETTINGS,
    onCommand: (command) => commands.push(command),
    onWindowCommand: (command) => commands.push(command),
  })
  const items = template.flatMap((menu) => (Array.isArray(menu.submenu) ? menu.submenu : []))
  const click = (item: MenuItemConstructorOptions | undefined): void => {
    // The handlers ignore what Electron passes to them.
    const handler = item?.click as (() => void) | undefined
    handler?.()
  }
  return { template, items, commands, click }
}

describe('APP-04 application menu', () => {
  it('holds every command exactly once and sends it when clicked', () => {
    const { items, commands, click } = setup()
    for (const command of MENU_COMMANDS) {
      const matching = items.filter((item) => item.id === command)
      expect(matching, command).toHaveLength(1)
      click(matching[0])
    }
    expect(commands).toEqual([...MENU_COMMANDS])
  })

  it.each([
    ['copy', 'Cmd+C'],
    ['paste', 'Cmd+V'],
    ['select-all', 'Cmd+A'],
    ['clear', 'Cmd+K'],
    ['zoom-in', 'Cmd+='],
    ['zoom-out', 'Cmd+-'],
    ['zoom-reset', 'Cmd+0'],
    ['phosphor-color', 'Cmd+1'],
    ['phosphor-ice', 'Cmd+2'],
    ['phosphor-green', 'Cmd+3'],
    ['phosphor-amber', 'Cmd+4'],
    ['cycle-effects', 'Cmd+Shift+E'],
    ['toggle-sound', 'Cmd+Shift+S'],
    ['focus-controls', 'Cmd+Shift+K'],
    ['minimize', 'Cmd+M'],
    ['close', 'Cmd+W'],
    ['quit', 'Cmd+Q'],
    ['toggle-boot-sequence', undefined],
  ])('gives %s the shortcut %s', (id, accelerator) => {
    expect(setup().items.find((item) => item.id === id)?.accelerator).toBe(accelerator)
  })

  it('uses no shortcut twice', () => {
    const shortcuts = setup(true).items.map((item) => item.accelerator).filter((accelerator) => accelerator !== undefined)
    expect(new Set(shortcuts).size).toBe(shortcuts.length)
  })

  it('closes and minimises the window itself, because the built-in roles need a title bar', () => {
    const { items, commands, click } = setup()
    for (const id of ['close', 'minimize']) click(items.find((item) => item.id === id))
    expect(commands).toEqual(['close', 'minimize'])
  })

  it('shows developer tools only to developers', () => {
    const hasTools = (developer: boolean) => setup(developer).items.some((item) => item.role === 'toggleDevTools')
    expect(hasTools(false)).toBe(false)
    expect(hasTools(true)).toBe(true)
  })

  it('ticks what is switched on', () => {
    const { items } = setup()
    const ticked = items.filter((item) => item.checked).map((item) => item.id)
    expect(ticked).toEqual(['phosphor-amber', 'toggle-boot-sequence'])
  })
})

describe('checkedCommands', () => {
  it('follows the settings', () => {
    const settings = { ...DEFAULT_SETTINGS, phosphor: 'ice', sound: true, bootSequence: false } as const
    expect(Object.fromEntries(checkedCommands(settings))).toEqual({
      'phosphor-color': false,
      'phosphor-ice': true,
      'phosphor-green': false,
      'phosphor-amber': false,
      'toggle-sound': true,
      'toggle-boot-sequence': false,
    })
  })
})

describe('updateTicks', () => {
  it('sets every tick, except that a radio item is never switched off: Electron would switch it on', () => {
    const items = new Map(
      [...checkedCommands(DEFAULT_SETTINGS)].map(([id, checked]) => [id as string, { type: id.startsWith('phosphor') ? 'radio' : 'checkbox', checked }]),
    )
    const writes: string[] = []
    const getItem = (id: string) => {
      const item = items.get(id)
      if (item === undefined) return null
      return {
        type: item.type,
        set checked(value: boolean) {
          writes.push(`${id}=${String(value)}`)
        },
      }
    }
    updateTicks(getItem, { ...DEFAULT_SETTINGS, phosphor: 'green', sound: true, bootSequence: false })
    expect(writes).toEqual(['phosphor-green=true', 'toggle-sound=true', 'toggle-boot-sequence=false'])
  })
})

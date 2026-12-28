import { COMMAND_IDS, COMMANDS, type CommandId, type ShortcutOverrides } from '@shared/commands'
import { DEFAULT_SETTINGS } from '@shared/settings'
import type { MenuItemConstructorOptions } from 'electron'
import { describe, expect, it } from 'vitest'
import { checkedCommands, createMenuTemplate, updateTicks } from './app-menu'

function setup(developer = false, shortcuts: ShortcutOverrides = {}, secureByHand = false) {
  const commands: CommandId[] = []
  const template = createMenuTemplate({
    appName: 'Retro-Term',
    developer,
    settings: { ...DEFAULT_SETTINGS, shortcuts },
    secureByHand,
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
    for (const command of COMMAND_IDS) {
      const matching = items.filter((item) => item.id === command)
      expect(matching, command).toHaveLength(1)
      click(matching[0])
    }
    expect(commands).toEqual([...COMMAND_IDS])
  })

  it('KEYS-01 gives every command its default shortcut', () => {
    const { items } = setup()
    for (const id of COMMAND_IDS) expect(items.find((item) => item.id === id)?.accelerator, id).toBe(COMMANDS[id].shortcut ?? undefined)
    expect(items.find((item) => item.id === 'quit')?.accelerator).toBe('Cmd+Q')
  })

  it('KEYS-05 shows the shortcuts the user has chosen', () => {
    const { items } = setup(false, { degauss: 'Cmd+K', settings: null })
    const shortcutOf = (id: CommandId) => items.find((item) => item.id === id)?.accelerator
    expect([shortcutOf('degauss'), shortcutOf('clear'), shortcutOf('settings')]).toEqual(['Cmd+K', undefined, undefined])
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

  it('REMOTE-16 has the way to take the monitor back in the menu Monitor', () => {
    const { template, commands, click } = setup()
    const monitor = template.find(({ label }) => label === 'Monitor')?.submenu
    const item = Array.isArray(monitor) ? monitor.find(({ id }) => id === 'take-back') : undefined
    expect(item).toMatchObject({ label: 'Take Monitor Back' })
    click(item)
    expect(commands).toEqual(['take-back'])
  })

  it('SEC-03 ticks secure keyboard entry while it is on by hand', () => {
    const ticked = (byHand: boolean) => setup(false, {}, byHand).items.find((item) => item.id === 'secure-input')
    expect(ticked(false)).toMatchObject({ type: 'checkbox', checked: false })
    expect(ticked(true)).toMatchObject({ type: 'checkbox', checked: true })
  })
})

describe('checkedCommands', () => {
  it('follows the settings', () => {
    const settings = { ...DEFAULT_SETTINGS, phosphor: 'ice', sound: true, bootSequence: false, compact: true } as const
    expect(Object.fromEntries(checkedCommands(settings, true))).toEqual({
      'phosphor-color': false,
      'phosphor-ice': true,
      'phosphor-green': false,
      'phosphor-amber': false,
      'phosphor-p7': false,
      'toggle-sound': true,
      'toggle-boot-sequence': false,
      'toggle-compact': true,
      'secure-input': true,
    })
  })
})

describe('updateTicks', () => {
  it('sets every tick, except that a radio item is never switched off: Electron would switch it on', () => {
    const items = new Map(
      [...checkedCommands(DEFAULT_SETTINGS, false)].map(([id, checked]) => [id as string, { type: id.startsWith('phosphor') ? 'radio' : 'checkbox', checked }]),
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
    updateTicks(getItem, { ...DEFAULT_SETTINGS, phosphor: 'green', sound: true, bootSequence: false }, true)
    expect(writes).toEqual(['phosphor-green=true', 'toggle-sound=true', 'toggle-boot-sequence=false', 'toggle-compact=false', 'secure-input=true'])
  })
})

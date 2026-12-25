import { BUTTON_COMMANDS } from '@shared/buttons'
import type { ShellList } from '@shared/ipc'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { chosenEntry, entriesOf, isShellGone, shellText } from './lists'
import { rowOf, type ListRow } from './rows'

const SHELLS: ShellList = {
  system: '/bin/zsh',
  shells: [{ path: '/bin/zsh', name: 'zsh', integrated: true }, { path: '/bin/bash', name: 'bash', integrated: true }, { path: '/bin/dash', name: 'dash', integrated: false }],
}
const listRow = (id: string): ListRow => {
  const row = rowOf(id)
  if (row?.kind !== 'list') throw new Error(`${id} has no list`)
  return row
}
const withShell = (shell: string): Settings => ({ ...DEFAULT_SETTINGS, shell })
const labels = (id: string, settings: Settings, shells: ShellList | null = SHELLS): string[] => entriesOf(listRow(id), settings, shells).map(({ label }) => label)

describe('PANEL-15 what a key can be given', () => {
  it('is nothing, a text, or any command under the name it has in the menu, in the order of KEYS', () => {
    const entries = entriesOf(listRow('button-2'), DEFAULT_SETTINGS, null)
    expect(entries).toHaveLength(BUTTON_COMMANDS.length + 2)
    expect(entries.slice(0, 4).map(({ name, detail }) => `${name} [${detail}]`)).toEqual(['Nothing []', 'A text []', 'Copy [COPY]', 'Paste [PASTE]'])
    expect([...new Set(entries.map(({ group }) => group))]).toEqual(['', 'EDIT', 'CHANNELS', 'MONITOR', 'VIEW', 'WINDOW'])
    expect(entries.filter(({ label }) => label.startsWith('PRESS KEY'))).toEqual([])
  })

  it('knows which one it has now', () => {
    const chosen = (buttons: Settings['buttons']): string | undefined => {
      const settings = { ...DEFAULT_SETTINGS, buttons }
      return entriesOf(listRow('button-1'), settings, null)[chosenEntry(listRow('button-1'), settings, null)]?.label
    }
    expect(chosen(DEFAULT_SETTINGS.buttons)).toBe('NEW CHANNEL')
    expect(chosen([null])).toBe('NOTHING')
    expect(chosen([{ text: 'git status', run: true }])).toBe('A TEXT')
  })

  it('shows the legend of the text it types now', () => {
    const settings: Settings = { ...DEFAULT_SETTINGS, buttons: [{ text: 'git status', run: true }] }
    expect(entriesOf(listRow('button-1'), settings, null)[1]).toMatchObject({ label: 'A TEXT', detail: 'GIT' })
  })
})

describe('PANEL-16 the shells that are installed', () => {
  it('SHELL-10 lists that of the system first, then every shell by name and path', () => {
    expect(entriesOf(listRow('shell'), DEFAULT_SETTINGS, SHELLS).map(({ label, detail }) => [label, detail])).toEqual([
      ['SYSTEM (zsh)', ''], ['zsh', '/bin/zsh'], ['bash', '/bin/bash'], ['dash', '/bin/dash'],
    ])
    expect(entriesOf(listRow('shell'), DEFAULT_SETTINGS, SHELLS).map(({ name }) => name)).toEqual(['System (zsh)', 'zsh, /bin/zsh', 'bash, /bin/bash', 'dash, /bin/dash'])
    expect(chosenEntry(listRow('shell'), DEFAULT_SETTINGS, SHELLS)).toBe(0)
    expect(chosenEntry(listRow('shell'), withShell('/bin/bash'), SHELLS)).toBe(2)
  })

  it('SHELL-12 says of a shell without integration what it lacks', () => {
    const [, zsh, , dash] = entriesOf(listRow('shell'), DEFAULT_SETTINGS, SHELLS)
    expect(zsh?.help).toBe('Channels opened from now on start it.')
    expect(dash?.help).toBe('It runs, but the monitor does not see its commands.')
  })

  it('SHELL-10 keeps a chosen shell that is gone in the list and says so', () => {
    const gone = withShell('/opt/homebrew/bin/fish')
    expect(isShellGone(gone, SHELLS)).toBe(true)
    expect(shellText(gone, SHELLS)).toBe('fish')
    const entries = entriesOf(listRow('shell'), gone, SHELLS)
    expect(entries.at(-1)).toMatchObject({ label: 'fish', detail: '/opt/homebrew/bin/fish', group: 'GONE', name: 'fish, gone, /opt/homebrew/bin/fish' })
    expect(chosenEntry(listRow('shell'), gone, SHELLS)).toBe(entries.length - 1)
    expect(isShellGone(withShell('/bin/bash'), SHELLS)).toBe(false)
    expect(isShellGone(DEFAULT_SETTINGS, SHELLS)).toBe(false)
  })

  it('claims nothing about a shell before the list has come', () => {
    for (const unknown of [null, { system: '', shells: [] }]) {
      expect(isShellGone(withShell('/bin/bash'), unknown)).toBe(false)
      expect(labels('shell', withShell('/bin/bash'), unknown)).toEqual(['SYSTEM', 'bash'])
      expect(shellText(DEFAULT_SETTINGS, unknown)).toBe('SYSTEM')
    }
    expect(shellText(DEFAULT_SETTINGS, SHELLS)).toBe('SYSTEM (zsh)')
  })
})

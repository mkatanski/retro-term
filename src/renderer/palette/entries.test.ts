import { COMMAND_IDS, COMMANDS } from '@shared/commands'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { ROWS } from '../panel'
import { createCatalogue, type ListedChannel, type PaletteEntry } from './entries'
import { rank } from './match'

const channel = (number: number, more: Partial<ListedChannel> = {}): ListedChannel => ({ number, title: 'zsh', shell: 'zsh', folder: null, ...more })
const listed = (settings = DEFAULT_SETTINGS, channels: readonly ListedChannel[] = []): readonly PaletteEntry[] => createCatalogue()(settings, channels)
const entry = (entries: readonly PaletteEntry[], id: string): PaletteEntry => {
  const found = entries.find((candidate) => candidate.id === id)
  if (found === undefined) throw new Error(`There is no ${id}`)
  return found
}
const search = (text: string, channels: readonly ListedChannel[] = []): string[] => (rank(listed(DEFAULT_SETTINGS, channels), text) ?? []).map(({ id }) => id)

describe('PAL-01 PANEL-18 KEYS-10 what the list is made of', () => {
  it('has every command there is, with its label and nothing written by hand', () => {
    const entries = listed()
    expect(entries.flatMap(({ does }) => (does.kind === 'command' ? [does.command] : []))).toEqual(COMMAND_IDS)
    for (const id of COMMAND_IDS) expect(entry(entries, `command:${id}`)).toMatchObject({ source: COMMANDS[id].group, label: COMMANDS[id].label.toUpperCase() })
  })

  it('has every row of the settings, in their order', () => {
    expect(listed().flatMap(({ does }) => (does.kind === 'setting' ? [does.row] : []))).toEqual(ROWS.map(({ id }) => id))
  })

  it('lists nothing twice', () => {
    const ids = listed(DEFAULT_SETTINGS, [channel(1), channel(2)]).map(({ id }) => id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('names the shortcuts as they are now', () => {
    const entries = listed({ ...DEFAULT_SETTINGS, shortcuts: { 'channel-new': 'Cmd+Shift+J', degauss: null } })
    expect(entry(entries, 'command:channel-new')).toMatchObject({ detail: 'CMD+SHIFT+J', spoken: 'New Channel, Command Shift J', keys: 'Meta+Shift+J' })
    // No shortcut is nothing to say in a list of names.
    expect(entry(entries, 'command:degauss')).toMatchObject({ detail: '', spoken: 'Degauss', keys: null })
    expect(entry(entries, 'setting:key:channel-new')).toMatchObject({ source: 'SET KEYS', detail: 'CMD+SHIFT+J' })
  })

  it('shows the values of the settings', () => {
    const entries = listed({ ...DEFAULT_SETTINGS, phosphor: 'green', sound: true, volume: 0.25 })
    expect(entry(entries, 'setting:phosphor')).toMatchObject({ source: 'SET PICTURE', label: 'PHOSPHOR', detail: 'GREEN', spoken: 'Phosphor, Picture settings, Green' })
    expect(entry(entries, 'setting:sound')).toMatchObject({ detail: 'ON', spoken: 'Sound, Sound settings, On' })
    expect(entry(entries, 'setting:volume')).toMatchObject({ detail: '25', spoken: 'Volume, Sound settings, 25' })
    expect(entry(entries, 'setting:version')).toMatchObject({ detail: '', spoken: 'Version, Service settings' })
  })

  it('has the open channels in front, with number, title and folder', () => {
    const entries = listed(DEFAULT_SETTINGS, [channel(1, { title: 'vim notes.md', folder: '/Users/me/Notes' }), channel(4)])
    expect(entries.slice(0, 3).map(({ id }) => id)).toEqual(['channel:1', 'channel:4', 'command:copy'])
    expect(entry(entries, 'channel:1')).toMatchObject({
      does: { kind: 'channel', number: 1 }, source: 'CH 1', label: 'vim notes.md', detail: '/Users/me/Notes', spoken: 'Channel 1, vim notes.md, /Users/me/Notes',
    })
    expect(entry(entries, 'channel:4')).toMatchObject({ detail: '', spoken: 'Channel 4, zsh' })
  })

  it('NFR-09 takes only so much of a title or folder that a program has made up', () => {
    const long = entry(listed(DEFAULT_SETTINGS, [channel(1, { title: 'x'.repeat(5_000), folder: `/${'y'.repeat(5_000)}` })]), 'channel:1')
    expect(long.label.length).toBeLessThanOrEqual(200)
    expect(long.detail.length).toBeLessThanOrEqual(200)
    // The end of a path says where it leads.
    expect(long.detail).toMatch(/^…y+$/)
  })

  it('leaves no control character in what is drawn', () => {
    expect(entry(listed(DEFAULT_SETTINGS, [channel(1, { folder: '/a\nb\x1b[31m' })]), 'channel:1').detail).toBe('/a b [31m')
  })

  it('is not made anew while nothing has changed', () => {
    const catalogue = createCatalogue()
    const channels = [channel(1)]
    const first = catalogue(DEFAULT_SETTINGS, channels)
    expect(catalogue(DEFAULT_SETTINGS, [channel(1)])).toBe(first)
    expect(catalogue({ ...DEFAULT_SETTINGS }, channels)).not.toBe(first)
    expect(catalogue(DEFAULT_SETTINGS, [channel(1, { title: 'vim' })])).not.toBe(first)
    // The app's own channel changes in place.
    const own = { number: 1, title: 'zsh', shell: 'zsh', folder: null }
    const before = catalogue(DEFAULT_SETTINGS, [own])
    own.title = 'make'
    expect(catalogue(DEFAULT_SETTINGS, [own])).not.toBe(before)
  })
})

describe('PAL-02 what is found', () => {
  it('nc finds New Channel, before the row for its shortcut', () => {
    const found = search('nc')
    expect(found[0]).toBe('command:channel-new')
    expect(found.indexOf('setting:key:channel-new')).toBeGreaterThan(found.indexOf('command:channel-next'))
  })

  it('finds a channel by its number, its title and its folder', () => {
    const channels = [channel(1), channel(2, { title: 'Łódź.md', folder: '/work/retro-term' })]
    expect(search('ch 2', channels)[0]).toBe('channel:2')
    expect(search('channel 2', channels).slice(0, 2)).toEqual(['channel:2', 'command:channel-2'])
    expect(search('lodz', channels)).toEqual(['channel:2'])
    expect(search('retro term', channels)[0]).toBe('channel:2')
  })

  it('finds a setting by its page and by the plain words of the settings screen', () => {
    expect(search('glow')[0]).toBe('setting:glow')
    expect(search('calls')).toContain('setting:callAfter')
    const plain = ROWS.find(({ words, page }) => page !== 'keys' && words.length > 0)
    expect(search(plain?.words[0] ?? '')).toContain(`setting:${plain?.id ?? ''}`)
  })
})

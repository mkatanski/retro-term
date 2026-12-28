import { BUTTON_COUNT, type ButtonAction } from '@shared/buttons'
import { COMMAND_IDS } from '@shared/commands'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { PAGE_IDS, rowOf, ROWS, rowsOfPage } from './rows'
import { changesOf, factoryPatch, idleReason, isChanged, restoreSummary, uptimeText, valueText } from './values'
import { searchRows } from './search'

const SERVERS = [{ id: 1, name: 'ada@harbour.example', since: '2026-12-28' }, { id: 4, name: 'ada@far.example:2222', since: '2027-01-02' }]

const withButton = (index: number, action: ButtonAction): Settings =>
  ({ ...DEFAULT_SETTINGS, buttons: DEFAULT_SETTINGS.buttons.map((other, at) => (at === index ? action : other)) })

describe('the rows of the settings screen', () => {
  it('PANEL-02 has a row for every setting', () => {
    const keys = new Set(ROWS.flatMap((row) => ('key' in row ? [row.key] : [])))
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (key !== 'shortcuts') expect(keys, key).toContain(key)
    }
  })

  it('PANEL-15 has a page with a row for each programmable key', () => {
    expect(rowsOfPage('buttons').map((row) => row.name)).toEqual(['Key 1', 'Key 2', 'Key 3', 'Key 4', 'Key 5'])
    expect(rowsOfPage('buttons')).toHaveLength(BUTTON_COUNT)
  })

  it('PANEL-16 has a page for the shell, closing, the clipboard and the interface', () => {
    expect(rowsOfPage('programs').map((row) => row.id)).toEqual(['shell', 'confirmClose', 'clipboardWrite', 'pictureFiles', 'api', 'remotePrograms', 'trusted-servers', 'scripting'])
  })

  it('REMOTE-13 has a row for programs on other machines, which can do nothing while the interface is off', () => {
    const row = rowOf('remotePrograms')
    if (row?.kind !== 'choice') throw new Error('No choice')
    expect([row.values, row.stops, row.stopNames]).toEqual([['ask', 'trusted', 'off'], ['ASK', 'TRUSTED', 'OFF'], ['Ask', 'Trusted', 'Off']])
    expect(valueText(row, DEFAULT_SETTINGS)).toBe('ASK')
    expect(isChanged(row, { ...DEFAULT_SETTINGS, remotePrograms: 'off' })).toBe(true)
    expect([idleReason(row, DEFAULT_SETTINGS), idleReason(row, { ...DEFAULT_SETTINGS, remotePrograms: 'off' }), idleReason(row, { ...DEFAULT_SETTINGS, api: false })]).toEqual([null, null, 'api'])
    for (const word of ['ssh', 'server', 'telnet', 'remote']) expect(searchRows(word, DEFAULT_SETTINGS).map(({ id }) => id), word).toContain('remotePrograms')
  })

  it('REMOTE-25 has a row for the servers that are trusted, which counts as changed while there is one', () => {
    const row = rowOf('trusted-servers')
    if (row?.kind !== 'list') throw new Error('No list')
    expect([valueText(row, DEFAULT_SETTINGS), valueText(row, DEFAULT_SETTINGS, SERVERS.slice(0, 1)), valueText(row, DEFAULT_SETTINGS, SERVERS)]).toEqual(['NONE', '1 SERVER', '2 SERVERS'])
    expect([isChanged(row, DEFAULT_SETTINGS), isChanged(row, DEFAULT_SETTINGS, SERVERS)]).toEqual([false, true])
    // Main alone says who is trusted, so there is no patch that would.
    expect(factoryPatch(row, DEFAULT_SETTINGS)).toBeNull()
    for (const word of ['ssh', 'always', 'trusted', 'far.example']) expect(searchRows(word, DEFAULT_SETTINGS, SERVERS).map(({ id }) => id), word).toContain('trusted-servers')
    expect(searchRows('far.example', DEFAULT_SETTINGS)).toEqual([])
  })

  it('REMOTE-25 FACTORY SETTINGS counts them: afterwards nobody is trusted', () => {
    expect(changesOf(DEFAULT_SETTINGS, SERVERS).map(({ row, from, to }) => `${row.label}  ${from} > ${to}`)).toEqual(['TRUSTED SERVERS  2 SERVERS > NONE'])
    expect(restoreSummary(DEFAULT_SETTINGS, SERVERS)).toBe('2 servers go.')
    expect(restoreSummary({ ...DEFAULT_SETTINGS, glow: 0.1 }, SERVERS.slice(0, 1))).toBe('Puts 1 setting back. 1 server goes.')
    expect(restoreSummary({ ...DEFAULT_SETTINGS, glow: 0.1, sound: true, shortcuts: { degauss: null } }, SERVERS)).toBe('Puts 2 settings, 1 shortcut back. 2 servers go.')
  })

  it('PANEL-18 has a page for selecting, pasting and typing', () => {
    expect(rowsOfPage('typing').map((row) => row.id)).toEqual(['selectionKeys', 'copyOnSelect', 'confirmPaste', 'secureInput', 'optionAsAlt', 'historyLines'])
    expect(rowsOfPage('behaviour').map((row) => row.id)).toContain('restoreChannels')
    const row = rowOf('historyLines')
    if (row === undefined) throw new Error('No row')
    expect(valueText(row, DEFAULT_SETTINGS)).toBe('10')
    expect(searchRows('password', DEFAULT_SETTINGS).map(({ id }) => id)).toEqual(['secureInput'])
  })

  it('PANEL-17 has the size of the chassis and the compact monitor on the page of the window', () => {
    expect(rowsOfPage('window').map((row) => row.id)).toEqual(['drop-down-key', 'key-state', 'dropDownHides', 'chassisSize', 'compact'])
    const row = rowOf('chassisSize')
    if (row === undefined) throw new Error('No row')
    expect(valueText(row, DEFAULT_SETTINGS)).toBe('100')
    expect(searchRows('housing', DEFAULT_SETTINGS).map(({ id }) => id)).toEqual(['chassisSize', 'compact'])
  })

  it('PANEL-02 has a row for the shortcut of every command', () => {
    const commands = rowsOfPage('keys').flatMap((row) => (row.kind === 'shortcut' ? [row.command] : []))
    expect(commands).toEqual(COMMAND_IDS)
  })

  it('names every row once, with a label of at most 20 letters outside KEYS and a help line of at most 53', () => {
    expect(new Set(ROWS.map((row) => row.id)).size).toBe(ROWS.length)
    for (const row of ROWS) {
      if (row.page !== 'keys') expect(row.label.length, row.label).toBeLessThanOrEqual(20)
      expect(row.help.length, row.help).toBeLessThanOrEqual(53)
      expect(row.help, row.id).not.toBe('')
      expect(PAGE_IDS).toContain(row.page)
    }
  })

  it('lets every choice fit into the 31 columns of a control with two blanks between its names', () => {
    for (const row of ROWS) {
      if (row.kind !== 'choice') continue
      expect(row.stops.join('  ').length, row.label).toBeLessThanOrEqual(31)
      expect(row.stops).toHaveLength(row.values.length)
      expect(row.stopNames).toHaveLength(row.values.length)
    }
  })

  it('PANEL-08 knows what differs from the factory, a shortcut once', () => {
    const settings: Settings = { ...DEFAULT_SETTINGS, glow: 0.72, sound: true, shortcuts: { 'drop-down': 'Cmd+Shift+Y' } }
    expect(changesOf(settings).map(({ row, from, to }) => `${row.label}  ${from} > ${to}`)).toEqual([
      'GLOW  72 > 50', 'SOUND  ON > OFF', 'DROP DOWN FROM ANYWHERE  CMD SHIFT Y > CTRL OPT T',
    ])
    expect(restoreSummary(settings)).toBe('Puts 2 settings and 1 shortcut back.')
    expect(restoreSummary({ ...DEFAULT_SETTINGS, glow: 0.1 })).toBe('Puts 1 setting back.')
    expect(ROWS.filter((row) => isChanged(row, settings)).map((row) => row.id)).toContain('drop-down-key')
  })

  it('PANEL-14 finds rows by label, page and plain words, and lists the changed ones for an empty text', () => {
    const ids = (text: string, settings = DEFAULT_SETTINGS): string[] => searchRows(text, settings).map((row) => row.id)
    expect(ids('gl')).toEqual(['glow', 'interference', 'glass', 'drop-down-key'])
    expect(ids('zoom')).toEqual(['fontSize', 'key:zoom-in', 'key:zoom-out', 'key:window-zoom'])
    expect(ids('sound')).toEqual(['sound', 'volume', 'hum', 'keyClicks', 'key:toggle-sound'])
    expect(ids('')).toEqual([])
    expect(ids('', { ...DEFAULT_SETTINGS, hum: 0.2, shortcuts: { degauss: null } })).toEqual(['hum', 'key:degauss'])
    expect(ids('xyz')).toEqual([])
  })

  it('PANEL-14 finds the keys by what they are and by what they do now, and the shell by its name', () => {
    const ids = (text: string, settings = DEFAULT_SETTINGS): string[] => searchRows(text, settings).map((row) => row.id)
    expect(ids('legend')).toEqual(['button-1', 'button-2', 'button-3', 'button-4', 'button-5'])
    expect(ids('degauss')).toEqual(['degauss', 'button-4', 'key:degauss'])
    expect(ids('git st')).toEqual([])
    expect(ids('git st', withButton(2, { text: 'git status', run: true }))).toEqual(['button-3'])
    expect(ids('fish')).toEqual([])
    expect(ids('fish', { ...DEFAULT_SETTINGS, shell: '/opt/homebrew/bin/fish' })).toEqual(['shell'])
    expect(ids('', { ...withButton(4, null), shell: '/bin/bash' })).toEqual(['shell', 'button-5'])
  })

  it('PANEL-08 compares a key by what it does, not by who made the list', () => {
    const copied: Settings = { ...DEFAULT_SETTINGS, buttons: structuredClone(DEFAULT_SETTINGS.buttons) }
    expect(changesOf(copied)).toEqual([])
    const settings: Settings = { ...withButton(1, { text: 'git status', run: true }), shell: '/opt/homebrew/bin/fish' }
    expect(changesOf(settings).map(({ row, from, to }) => `${row.label}  ${from} > ${to}`)).toEqual(['SHELL  fish > SYSTEM', 'KEY 2  "git status" RETURN > FIND'])
    expect(restoreSummary(settings)).toBe('Puts 2 settings back.')
  })

  it('PANEL-15 words what a key does', () => {
    const row = rowOf('button-1')
    if (row === undefined) throw new Error('No row')
    expect(valueText(row, DEFAULT_SETTINGS)).toBe('NEW CHANNEL')
    expect(valueText(row, withButton(0, null))).toBe('NOTHING')
    expect(valueText(row, withButton(0, { text: 'ls ', run: false }))).toBe('"ls "')
    expect(valueText(row, withButton(0, { text: 'x'.repeat(512), run: true }))).toBe(`"${'x'.repeat(19)}…" RETURN`)
    expect(factoryPatch(row, { ...withButton(3, null), buttons: [null, null, null, null, null] })).toEqual({ buttons: [{ command: 'channel-new' }, null, null, null, null] })
  })

  it('PANEL-12 words the uptime without seconds, so that it changes once a minute', () => {
    expect(uptimeText(59)).toBe('0 MIN')
    expect(uptimeText(4 * 60 + 17)).toBe('4 MIN')
    expect(uptimeText(2 * 3600 + 4 * 60)).toBe('2 H 4 MIN')
    expect(uptimeText(2 * 86400 + 4 * 3600 + 17 * 60)).toBe('2 D 4 H 17 MIN')
  })
})

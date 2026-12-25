import { COMMAND_IDS } from '@shared/commands'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { PAGE_IDS, ROWS, rowsOfPage } from './rows'
import { changesOf, isChanged, restoreSummary, uptimeText } from './values'
import { searchRows } from './search'

describe('the rows of the settings screen', () => {
  it('PANEL-02 has a row for every setting', () => {
    const keys = new Set(ROWS.flatMap((row) => (row.kind === 'slider' || row.kind === 'choice' || row.kind === 'switch' ? [row.key] : [])))
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (key !== 'shortcuts') expect(keys, key).toContain(key)
    }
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
    expect(ids('zoom')).toEqual(['fontSize', 'key:zoom-in', 'key:zoom-out'])
    expect(ids('sound')).toEqual(['sound', 'volume', 'hum', 'keyClicks', 'key:toggle-sound'])
    expect(ids('')).toEqual([])
    expect(ids('', { ...DEFAULT_SETTINGS, hum: 0.2, shortcuts: { degauss: null } })).toEqual(['hum', 'key:degauss'])
    expect(ids('xyz')).toEqual([])
  })

  it('PANEL-12 words the uptime without seconds, so that it changes once a minute', () => {
    expect(uptimeText(59)).toBe('0 MIN')
    expect(uptimeText(4 * 60 + 17)).toBe('4 MIN')
    expect(uptimeText(2 * 3600 + 4 * 60)).toBe('2 H 4 MIN')
    expect(uptimeText(2 * 86400 + 4 * 3600 + 17 * 60)).toBe('2 D 4 H 17 MIN')
  })
})

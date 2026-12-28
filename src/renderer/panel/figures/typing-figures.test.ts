import { HISTORY_LINES, OPTION_AS_ALT, type Settings } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { ROWS, rowsOfPage } from '../catalog/rows'
import { playerAt, viewOf } from '../draw/testing'
import { figureFor } from './choose'

/** Title and reading of the field for a row. */
function fieldOf(row: string, settings: Partial<Settings> = {}): readonly [title: string, reading: string] {
  const { state, machine, load } = viewOf(playerAt(110, 20, settings))
  const { title, reading } = figureFor({ state, settings: state.settings, machine, load, row })
  return [title, reading]
}

describe('PANEL-18 figures of the settings of the fifth version', () => {
  it('has a figure of its own for every setting that is no matter of the picture', () => {
    const testCard = fieldOf('brightness')[0]
    const without = ROWS.filter(({ page, kind }) => page !== 'picture' && ['switch', 'choice', 'slider'].includes(kind)).filter(({ id }) => fieldOf(id)[0] === testCard)
    expect(without.map(({ id }) => id)).toEqual([])
  })

  it.each([
    ['restoreChannels', 'AFTER A RESTART', 'THE SAME CHANNELS', 'ONE NEW CHANNEL'],
    ['selectionKeys', 'Y ON A SELECTION', 'COPIES IT', 'IS TYPED'],
    ['copyOnSelect', 'THE BUTTON IS LET GO', 'COPIED', 'ONLY SELECTED'],
    ['confirmPaste', 'SEVERAL LINES PASTED', 'ASKS FIRST', 'RUN AT ONCE'],
    ['secureInput', 'A PASSWORD IS TYPED', 'NOBODY LISTENS', 'OTHERS MAY LISTEN'],
    ['pictureFiles', 'PICTURE FROM A FILE', 'OPEN', 'SHUT'],
    ['scripting', 'A SCRIPT GIVES ORDERS', 'OBEYED', 'REFUSED'],
  ] as const)('says for %s what it does', (key, title, on, off) => {
    expect(fieldOf(key, { [key]: true })).toEqual([title, on])
    expect(fieldOf(key, { [key]: false })).toEqual([title, off])
  })

  it('REMOTE-13 shows whether a program far away is asked about, and that it gets nothing without the interface', () => {
    const title = 'A PROGRAM FAR AWAY'
    expect(fieldOf('remotePrograms')).toEqual([title, 'ASKS FIRST'])
    expect(fieldOf('remotePrograms', { remotePrograms: 'trusted' })).toEqual([title, 'FROM THE LIST ONLY'])
    expect(fieldOf('remotePrograms', { remotePrograms: 'off' })).toEqual([title, 'REFUSED'])
    expect(fieldOf('remotePrograms', { api: false })).toEqual([title, 'REFUSED'])
  })

  it('REMOTE-25 shows whether a server on the list gets in', () => {
    const servers = [{ id: 1, name: 'ada@harbour.example', since: '2026-12-28' }]
    const reading = (settings: Partial<Settings>, trusted = servers): string => {
      const { state, machine, load } = viewOf(playerAt(110, 20, settings).send({ type: 'servers', servers: trusted }))
      return figureFor({ state, settings: state.settings, machine, load, row: 'trusted-servers' }).reading
    }
    expect([reading({}, []), reading({}), reading({ remotePrograms: 'trusted' }), reading({ remotePrograms: 'off' }), reading({ api: false })]).toEqual(['NOBODY IS TRUSTED', 'COMES IN', 'COMES IN', 'REFUSED', 'REFUSED'])
  })

  it('names the Option keys that are Alt', () => {
    expect(OPTION_AS_ALT.map((optionAsAlt) => fieldOf('optionAsAlt', { optionAsAlt })[1])).toEqual(['BOTH TYPE ACCENTS', 'LEFT IS ALT', 'RIGHT IS ALT', 'BOTH ARE ALT'])
  })

  it('says how much memory a full history takes', () => {
    expect(HISTORY_LINES.map((historyLines) => fieldOf('historyLines', { historyLines })[1])).toEqual([
      '2 MB WHEN FULL', '9 MB WHEN FULL', '18 MB WHEN FULL', '45 MB WHEN FULL', '90 MB WHEN FULL', '180 MB WHEN FULL',
    ])
  })

  it('leaves room for title and reading in one line of the field', () => {
    for (const { id } of rowsOfPage('typing')) {
      const [title, reading] = fieldOf(id)
      expect(title.length + reading.length + 2, id).toBeLessThanOrEqual(42)
    }
  })
})

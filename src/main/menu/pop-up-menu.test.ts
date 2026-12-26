import type { MenuCommand } from '@shared/commands'
import { describe, expect, it } from 'vitest'
import { createPopUpItems, type PopUpSubject } from './pop-up-menu'
import { RecordingPopUp } from './recording-pop-up'

function setUp(context: Omit<PopUpSubject, 'file'> & Partial<PopUpSubject>) {
  const log: string[] = []
  const menu = new RecordingPopUp()
  menu.show(createPopUpItems({ file: null, ...context }, {
    onCommand: (command: MenuCommand) => { log.push(command) },
    openLink: (target) => { log.push(`open ${target}`) },
    copyText: (text) => { log.push(`copy ${text}`) },
    define: (word) => { log.push(`define ${word}`) },
    preview: ({ path, name }) => { log.push(`preview ${path} as ${name}`) },
  }))
  return { menu, log }
}
const LINK = 'https://example.com'

describe('createPopUpItems', () => {
  it('INPUT-12 offers what can be done with the terminal', () => {
    expect(setUp({ hasSelection: true, link: null }).menu.labels).toEqual(['Copy', 'Paste', 'Select All', '-', 'Find', '-', 'Clear'])
  })

  it('INPUT-12 a link comes first', () => {
    expect(setUp({ hasSelection: true, link: LINK }).menu.labels.slice(0, 4)).toEqual(['Open Link', 'Copy Link', '-', 'Copy'])
  })

  it('INPUT-12 there is nothing to copy without a selection', () => {
    expect(setUp({ hasSelection: false, link: LINK }).menu.disabled).toEqual(['Copy'])
    expect(setUp({ hasSelection: true, link: null }).menu.disabled).toEqual([])
  })

  it('INPUT-12 sends commands, and takes care of links itself', () => {
    const { menu, log } = setUp({ hasSelection: true, link: LINK })
    for (const label of ['Open Link', 'Copy Link', 'Copy', 'Paste', 'Select All', 'Find', 'Clear']) menu.choose(label)
    expect(log).toEqual([`open ${LINK}`, `copy ${LINK}`, 'copy', 'paste', 'select-all', 'find', 'clear'])
  })

  it('APP-16 names the word and the file under the pointer, and what does not lie there is not in it', () => {
    const file = { path: '/tmp/notes.txt', name: 'notes.txt' }
    const labels = (context: Partial<PopUpSubject>): readonly string[] => setUp({ hasSelection: true, link: null, ...context }).menu.labels.slice(0, 4)
    expect(labels({ word: 'notes', file })).toEqual(['Look Up "notes"', 'Quick Look "notes.txt"', '-', 'Copy'])
    expect(labels({ word: 'notes' })).toEqual(['Look Up "notes"', '-', 'Copy', 'Paste'])
    expect(labels({ file })).toEqual(['Quick Look "notes.txt"', '-', 'Copy', 'Paste'])
    expect(setUp({ hasSelection: true, link: LINK, word: 'notes', file }).menu.labels.slice(0, 7))
      .toEqual(['Open Link', 'Copy Link', '-', 'Look Up "notes"', 'Quick Look "notes.txt"', '-', 'Copy'])
  })

  it('APP-16 shows either only when it is chosen', () => {
    const { menu, log } = setUp({ hasSelection: true, link: null, word: 'notes', file: { path: '/tmp/notes.txt', name: 'notes.txt' } })
    expect(log).toEqual([])
    menu.choose('Look Up "notes"')
    menu.choose('Quick Look "notes.txt"')
    expect(log).toEqual(['define notes', 'preview /tmp/notes.txt as notes.txt'])
  })
})

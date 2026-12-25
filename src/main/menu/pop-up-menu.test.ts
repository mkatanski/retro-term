import type { MenuCommand } from '@shared/commands'
import type { PopUpContext } from '@shared/ipc'
import { describe, expect, it } from 'vitest'
import { createPopUpItems } from './pop-up-menu'
import { RecordingPopUp } from './recording-pop-up'

function setUp(context: PopUpContext) {
  const log: string[] = []
  const menu = new RecordingPopUp()
  menu.show(createPopUpItems(context, {
    onCommand: (command: MenuCommand) => { log.push(command) },
    openLink: (target) => { log.push(`open ${target}`) },
    copyText: (text) => { log.push(`copy ${text}`) },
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
})

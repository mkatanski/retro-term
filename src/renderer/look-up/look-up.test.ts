// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { computeLayout } from '../chassis/layout'
import type { ScreenGeometry } from '../input'
import { createTestSession, type TestSession } from '../terminal/testing'
import { createLookUp, type FilesOf, type LookUp } from './look-up'

const geometry: ScreenGeometry = {
  layout: computeLayout({ width: 1280, height: 960 }),
  metrics: { cols: 30, rows: 4, cellWidth: 30, cellHeight: 60, originX: 40, originY: 40 }, curvature: 0, sag: 0,
}
const HERE: FilesOf = { id: 'one', folder: '/tmp', session: { folder: { host: 'mac', path: '/tmp' } } }

let test: TestSession
let surface: HTMLDivElement
let input: HTMLTextAreaElement
let files: FilesOf
let lookUp: LookUp

beforeEach(async () => {
  test = createTestSession(30, 4)
  await test.feed('see notes.txt now\r\n1234')
  test.session.sync()
  surface = document.createElement('div')
  input = document.createElement('textarea')
  document.body.replaceChildren(surface, input)
  input.value = 'typed'
  input.focus()
  input.setSelectionRange(1, 3)
  files = HERE
  lookUp = createLookUp({ window, surface, geometry: () => geometry, files: () => files })
})
afterEach(() => { lookUp.release() })

const under = (): string => surface.shadowRoot?.textContent ?? ''
const selected = (): string => document.getSelection()?.toString() ?? ''
const happen = (type: string): void => { window.dispatchEvent(new Event(type)) }

describe('the word under the pointer', () => {
  it('APP-16 lies there for a force click or a tap with three fingers, which macOS tells nobody of', () => {
    lookUp.look(test.session, { col: 1, row: 0 })
    expect(under()).toBe('see')
    lookUp.look(test.session, { col: 15, row: 0 })
    expect(under()).toBe('now')
  })

  it('APP-16 is gone where there is no word, beside the text, and while something else is shown', () => {
    for (const [session, cell] of [[test.session, { col: 2, row: 1 }], [test.session, null], [null, { col: 1, row: 0 }]] as const) {
      lookUp.look(test.session, { col: 1, row: 0 })
      expect(under()).toBe('see')
      lookUp.look(session, cell)
      expect(under()).toBe('')
    }
  })

  it('APP-16 goes with the text under a pointer that rests, but not ahead of its picture', async () => {
    const look = (): string => {
      test.session.sync()
      lookUp.look(test.session, { col: 1, row: 0 })
      return under()
    }
    expect(look()).toBe('see')
    await test.feed('\x1b[?2026h\x1b[Hnew text')
    expect(look()).toBe('see')
    await test.feed('\x1b[?2026l')
    expect(look()).toBe('new')
  })

  it('APP-16 leaves every event to the glass', () => {
    lookUp.look(test.session, { col: 1, row: 0 })
    const targets: (EventTarget | null)[] = []
    window.addEventListener('mousemove', ({ target }) => { targets.push(target) }, { once: true })
    surface.shadowRoot?.querySelector('span')?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, composed: true }))
    expect(targets).toEqual([surface])
  })
})

describe('what the menu is told', () => {
  it('APP-16 the word, the names it may have as a file, and where its shell is', () => {
    expect(lookUp.ask(test.session, { col: 5, row: 0 })).toEqual({
      word: 'notes', files: { session: 'one', folder: '/tmp', names: expect.arrayContaining(['notes.txt', 'see notes.txt']) as unknown },
    })
    expect(lookUp.ask(test.session, { col: 1, row: 1 })).toEqual({ files: { session: 'one', folder: '/tmp', names: ['1234'] } })
    expect(lookUp.ask(test.session, { col: 20, row: 0 })).toEqual({ files: { session: 'one', folder: '/tmp', names: [] } })
    expect(lookUp.ask(test.session, null)).toEqual({})
  })

  it('APP-16 nothing of files when the shell is on another host, or there is none', () => {
    files = { ...HERE, folder: null, session: { folder: { host: 'server', path: '/tmp' } } }
    expect(lookUp.ask(test.session, { col: 5, row: 0 })).toEqual({ word: 'notes' })
    files = { ...HERE, id: null }
    expect(lookUp.ask(test.session, { col: 5, row: 0 })).toEqual({ word: 'notes' })
  })

  it('APP-16 a shell that has not said where it is may still name a file by its whole path', () => {
    files = { id: 'one', folder: null, session: { folder: null } }
    expect(lookUp.ask(test.session, { col: 5, row: 0 }).files).toMatchObject({ session: 'one', folder: null })
  })
})

describe('the word that the menu names', () => {
  it('APP-16 is selected while the menu is open, for macOS looks up nothing else', () => {
    lookUp.ask(test.session, { col: 5, row: 0 })
    expect(selected()).toBe('notes')
    expect(document.activeElement).toBe(input)
  })

  it('APP-16 stays when the text goes on and the mouse moves', async () => {
    lookUp.ask(test.session, { col: 5, row: 0 })
    await test.feed('\x1b[2J')
    lookUp.look(test.session, { col: 5, row: 0 })
    happen('mousemove')
    expect(selected()).toBe('notes')
  })

  it.each(['mousemove', 'keydown', 'mousedown', 'wheel'])('APP-16 once the menu is closed, %s gives the field its selection back', (type) => {
    lookUp.ask(test.session, { col: 5, row: 0 })
    lookUp.menuClosed()
    expect(selected()).toBe('notes')
    happen(type)
    expect(selected()).not.toBe('notes')
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3])
    expect(document.body.textContent).not.toContain('notes')
  })

  it.each(['keydown', 'mousedown'])('APP-16 whoever does not wait for the menu types where he did before: %s', (type) => {
    lookUp.ask(test.session, { col: 5, row: 0 })
    happen(type)
    expect(selected()).not.toBe('notes')
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3])
  })

  it('APP-16 takes nothing from who has selected something meanwhile', () => {
    lookUp.ask(test.session, { col: 5, row: 0 })
    input.setSelectionRange(0, 5)
    document.getSelection()?.removeAllRanges()
    lookUp.release()
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 5])
  })

  it('APP-16 without a word nothing is selected', () => {
    lookUp.ask(test.session, { col: 1, row: 1 })
    expect(selected()).toBe('')
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 3])
  })

  it('APP-16 works where nobody types, as in copy mode', () => {
    input.blur()
    lookUp.ask(test.session, { col: 5, row: 0 })
    expect(selected()).toBe('notes')
    lookUp.release()
    expect(selected()).toBe('')
  })
})

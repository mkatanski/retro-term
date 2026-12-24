// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createMirror } from './mirror'
import { createTestSession } from './testing'

const rowsOf = (element: HTMLElement): (string | null)[] => [...element.children].map((child) => child.textContent)

describe('createMirror A11Y-01', () => {
  it('has one div per visible row, right-trimmed, wide characters once', async () => {
    const element = document.createElement('div')
    const mirror = createMirror(element)
    const { session, frame } = createTestSession(12, 4)
    await frame('% ls  \r\n  漢字 ok\r\n\x1b[7m  \x1b[m')
    mirror.update(session)
    expect(rowsOf(element)).toEqual(['% ls', '  漢字 ok', '', ''])
    expect([...element.children].every((child) => child.tagName === 'DIV')).toBe(true)
  })

  it('touches only the rows that changed', async () => {
    const element = document.createElement('div')
    const mirror = createMirror(element)
    const { session, frame } = createTestSession(12, 3)
    await frame('one\r\ntwo')
    mirror.update(session)
    const observer = new MutationObserver(() => undefined)
    observer.observe(element, { childList: true, characterData: true, subtree: true })
    mirror.update(session)
    expect(observer.takeRecords()).toEqual([])
    await frame('!')
    mirror.update(session)
    const touched = new Set(observer.takeRecords().map(({ target }) => target.textContent))
    expect([...touched]).toEqual(['two!'])
  })

  it('follows a resize', async () => {
    const element = document.createElement('div')
    element.textContent = 'placeholder'
    const mirror = createMirror(element)
    const { session, frame } = createTestSession(12, 4)
    await frame('one\r\ntwo\r\nthree')
    mirror.update(session)
    session.resize(12, 2)
    mirror.update(session)
    expect(rowsOf(element)).toEqual(['two', 'three'])
    session.resize(12, 5)
    mirror.update(session)
    expect(rowsOf(element)).toEqual(['one', 'two', 'three', '', ''])
  })
})

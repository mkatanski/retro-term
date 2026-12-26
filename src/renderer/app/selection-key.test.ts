import { beforeEach, describe, expect, it } from 'vitest'
import { createTestSession, type TestSession } from '../terminal/testing'
import { createSelectionKey, type SelectionKey } from './selection-key'

let test: TestSession
let isOn: boolean
let log: string[]
let takes: SelectionKey

beforeEach(async () => {
  test = createTestSession(20, 5)
  await test.feed(Array.from({ length: 12 }, (_, index) => `row ${index}`).join('\r\n'))
  isOn = true
  log = []
  takes = createSelectionKey({ isOn: () => isOn, selection: () => test.session.selection, copy: (text) => { log.push(text) }, dropKey: () => { log.push('drop') } })
})

const y = (init: Partial<Parameters<SelectionKey>[0]> = {}): boolean =>
  takes({ key: 'y', code: 'KeyY', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false, isComposing: false, keyCode: 89, ...init })
const select = (): void => { test.session.selection.word({ col: 0, row: 1 }) }

describe('SEL-06 y without copy mode', () => {
  it('copies what the mouse has selected, once', () => {
    expect(y(), 'nothing is selected').toBe(false)
    select()
    expect(y()).toBe(true)
    expect(log).toEqual(['row', 'drop'])
    expect(test.session.selection.isEmpty).toBe(true)
    expect(y()).toBe(false)
  })

  it('is the only key, and only by itself', () => {
    select()
    const others: Partial<Parameters<SelectionKey>[0]>[] = [
      { key: 'x', code: 'KeyX' }, { key: 'Y', shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }, { repeat: true },
    ]
    for (const init of others) expect(y(init), JSON.stringify(init)).toBe(false)
    expect(log).toEqual([])
    expect(y({ key: 'н' }), 'by its place where there are no Latin letters').toBe(true)
  })

  it('is not for what was selected in another way, or has been copied', () => {
    test.session.selectAll()
    expect(y()).toBe(false)
    select()
    expect(test.session.selection.take()).toBe('row')
    expect(y()).toBe(false)
    select()
    expect(y(), 'something else is selected now').toBe(true)
  })

  it('is not for what is out of view, but for what is partly there', () => {
    select()
    test.session.scrollLines(-7)
    expect(y()).toBe(false)
    test.session.scrollToBottom()
    test.session.selection.start({ col: 0, row: 0 })
    test.session.selection.extend({ col: 2, row: 4 })
    test.session.scrollLines(-2)
    expect(y()).toBe(true)
  })

  it('can be turned off', () => {
    select()
    isOn = false
    expect(y()).toBe(false)
  })
})

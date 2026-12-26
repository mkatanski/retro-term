// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createFindField, type FindField } from './find-field'

let field: FindField
let input: HTMLInputElement
let line: HTMLElement
let count: HTMLElement
let events: string[]

beforeEach(() => {
  line = document.createElement('div')
  input = document.createElement('input')
  count = document.createElement('div')
  line.hidden = true
  line.append(input, count)
  document.body.replaceChildren(line)
  events = []
  field = createFindField({ line, input, count }, {
    onEdit: () => { events.push(`edit ${field.state.text}`) },
    onStep: (direction) => { events.push(direction === -1 ? 'older' : 'newer') },
    onAccept: () => { events.push('accept') },
    onClose: () => { events.push('close') },
  })
})

/** Returns false when the page prevented the default action. */
const key = (name: string, init: KeyboardEventInit = {}): boolean =>
  input.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }))

describe('FIND-01 the field', () => {
  it('opens with the last search, all of it selected', () => {
    field.open('cat')
    expect(line.hidden).toBe(false)
    expect(document.activeElement).toBe(input)
    expect(field.state).toEqual({ text: 'cat', from: 0, to: 3, composed: null })
    field.close()
    expect(line.hidden).toBe(true)
  })

  it('tells of every change', () => {
    field.open('')
    input.value = 'ą'
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
    expect(events).toEqual(['edit ą'])
  })

  it('takes a paste as one line', () => {
    field.open('cat')
    field.insert('two\rlines\tand\x1b more')
    expect(field.state.text).toBe('two lines and  more')
    field.insert('!')
    expect(field.state.text).toBe('two lines and  more!')
    field.insert('x'.repeat(1000))
    expect(field.state.text).toHaveLength(256)
    expect(events).toHaveLength(3)
  })

  it('shows what an input method is composing', () => {
    field.open('')
    field.insert('ab')
    input.setSelectionRange(1, 1)
    input.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }))
    input.value = 'aにほb'
    input.dispatchEvent(new CompositionEvent('compositionupdate', { data: 'にほ' }))
    expect(field.state.composed).toEqual([1, 3])
    input.dispatchEvent(new CompositionEvent('compositionend', { data: 'にほ' }))
    expect(field.state.composed).toBeNull()
    expect(events.at(-1), 'only now is it a text to look for').toBe('edit aにほb')
  })

  it('says how many there are, once', async () => {
    let changes = 0
    new MutationObserver((records) => { changes += records.length }).observe(count, { childList: true, characterData: true, subtree: true })
    field.say('3 of 17')
    field.say('3 of 17')
    await Promise.resolve()
    expect(count.textContent).toBe('3 of 17')
    expect(changes).toBe(1)
  })
})

describe('FIND-05 FIND-06 the keys of the field', () => {
  it('Up goes to older matches, Down to newer ones, Return takes the current one, Escape closes', () => {
    field.open('')
    expect([key('ArrowUp'), key('ArrowDown'), key('Enter'), key('Escape'), key('Tab')]).toEqual([false, false, false, false, false])
    expect(events).toEqual(['older', 'newer', 'accept', 'close'])
  })

  it('leaves the others to the field, and all of them to an input method', () => {
    field.open('')
    expect([key('a'), key('ArrowLeft'), key('Backspace'), key('ArrowUp', { shiftKey: true }), key('ArrowDown', { metaKey: true })]).toEqual([true, true, true, true, true])
    expect([key('Enter', { isComposing: true }), key('Escape', { keyCode: 229 })]).toEqual([true, true])
    expect(events).toEqual([])
  })
})

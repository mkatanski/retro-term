import { describe, expect, it } from 'vitest'
import { acceleratorOf, acceleratorProblem, parseAccelerator, type KeyPress } from './accelerator'

const press = (code: string, held: Partial<KeyPress> = {}): KeyPress => ({ code, key: '', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...held })

describe('KEYS-02 parseAccelerator', () => {
  it.each([
    ['Shift+Cmd+E', 'Cmd+Shift+E'],
    ['Cmd+,', 'Cmd+,'],
    ['Alt+Ctrl+F13', 'Ctrl+Alt+F13'],
    ['F20', 'F20'],
  ])('writes %s as %s', (value, expected) => {
    expect(parseAccelerator(value)).toBe(expected)
  })

  it.each(['', 'Cmd', 'Cmd+', 'Cmd+Cmd+E', 'Cmd+e', 'Hyper+E', 'Cmd+F21', 'Cmd+E+F', 7, null, 'Cmd+__proto__'])('refuses %j', (value) => {
    expect(parseAccelerator(value)).toBeNull()
  })
})

describe('KEYS-03 acceleratorOf', () => {
  it('reads the physical key, because Option changes the character', () => {
    expect(acceleratorOf(press('KeyE', { key: 'ę', altKey: true, metaKey: true }))).toBe('Cmd+Alt+E')
  })

  it.each([
    [press('Digit5', { metaKey: true }), 'Cmd+5'],
    [press('BracketRight', { metaKey: true, shiftKey: true }), 'Cmd+Shift+]'],
    [press('Tab', { ctrlKey: true }), 'Ctrl+Tab'],
    [press('F13'), 'F13'],
    [press('ArrowUp', { metaKey: true }), 'Cmd+Up'],
  ])('names a press', (event, expected) => {
    expect(acceleratorOf(event)).toBe(expected)
  })

  it.each(['MetaLeft', 'ShiftRight', 'AltLeft', 'ControlLeft', 'CapsLock', 'Fn', ''])('waits while only %s is held', (code) => {
    expect(acceleratorOf(press(code, { metaKey: true }))).toBeNull()
  })
})

describe('KEYS-04 acceleratorProblem', () => {
  it.each(['Cmd+E', 'Ctrl+Alt+T', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'F13', 'Shift+F19'])('allows %s', (accelerator) => {
    expect(acceleratorProblem(accelerator)).toBeNull()
  })

  it.each(['Ctrl+C', 'Alt+A', 'Shift+A', 'A', 'F5', 'Ctrl+Shift+C', 'Alt+Shift+Z'])('leaves %s to the shell', (accelerator) => {
    expect(acceleratorProblem(accelerator)).toBe('needs-command')
  })

  it.each(['Cmd+Q', 'Cmd+H', 'Cmd+Left', 'Cmd+Backspace', 'Cmd+Tab'])('keeps %s for the system and the line editor', (accelerator) => {
    expect(acceleratorProblem(accelerator)).toBe('reserved')
  })

  it('knows an unfinished one', () => {
    expect(acceleratorProblem('Cmd+')).toBe('incomplete')
  })
})

import { describe, expect, it } from 'vitest'
import { DEFAULT_MODES } from '../terminal/modes'
import { createKeyReports, type KeyEventLike } from './key-reports'
import { US_LAYOUT } from './keyboard-layout'

const CSI = '\x1b['

function setup(flags: number) {
  let keyboardFlags = flags
  const reports = createKeyReports({ modes: () => ({ ...DEFAULT_MODES, keyboardFlags }), layout: US_LAYOUT })
  return { reports, ask: (next: number) => { keyboardFlags = next } }
}

const event = (key: string, code: string, extra: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key, code, keyCode: 0, location: 0, repeat: false, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, isComposing: false,
  getModifierState: () => false, ...extra,
})

describe('KBD-01 key reports', () => {
  it('tells a press, its repeats and the release', () => {
    const { reports } = setup(3)
    expect(reports.down(event('ArrowUp', 'ArrowUp'))).toEqual({ data: `${CSI}A`, isTyped: true })
    expect(reports.down(event('ArrowUp', 'ArrowUp', { repeat: true }))).toEqual({ data: `${CSI}1;1:2A`, isTyped: true })
    expect(reports.up(event('ArrowUp', 'ArrowUp'))).toBe(`${CSI}1;1:3A`)
    expect(reports.up(event('ArrowUp', 'ArrowUp'))).toBe('')
  })

  it('a modifier is no typing', () => {
    const { reports } = setup(10)
    expect(reports.down(event('Shift', 'ShiftLeft', { shiftKey: true }))).toEqual({ data: `${CSI}57441;2u`, isTyped: false })
    expect(reports.up(event('Shift', 'ShiftLeft'))).toBe(`${CSI}57441;1:3u`)
  })

  it('KBD-02 what was pressed as ą is let go as ą, though Option was let go first', () => {
    const { reports } = setup(10)
    reports.down(event('ą', 'KeyA', { altKey: true }))
    expect(reports.up(event('a', 'KeyA'))).toBe(`${CSI}261;1:3u`)
  })

  it('does not tell of the release of a key that was pressed for somebody else', () => {
    const { reports, ask } = setup(0)
    expect(reports.down(event('Enter', 'Enter'))).toEqual({ data: '\r', isTyped: true })
    ask(11)
    expect(reports.up(event('Enter', 'Enter'))).toBe('')
    reports.down(event('q', 'KeyQ'))
    ask(0)
    expect(reports.up(event('q', 'KeyQ'))).toBe('')
  })

  it('lets go of what was held with Cmd, because macOS says nothing of it', () => {
    const { reports } = setup(10)
    reports.down(event('Meta', 'MetaLeft', { metaKey: true }))
    reports.down(event('s', 'KeyS', { metaKey: true }))
    expect(reports.up(event('Meta', 'MetaLeft'))).toBe(`${CSI}115;1:3u${CSI}57444;1:3u`)
  })

  it('lets go of everything when the keyboard goes away', () => {
    const { reports } = setup(10)
    reports.down(event('Control', 'ControlLeft', { ctrlKey: true }))
    reports.down(event('ArrowUp', 'ArrowUp', { ctrlKey: true }))
    expect(reports.letGo()).toBe(`${CSI}57442;1:3u${CSI}1;1:3A`)
    expect(reports.letGo()).toBe('')
  })

  it('knows the locks and the keypad', () => {
    const { reports } = setup(8)
    expect(reports.down(event('A', 'KeyA', { getModifierState: (name) => name === 'CapsLock' }))?.data).toBe(`${CSI}97;65u`)
    expect(reports.down(event('5', 'Numpad5', { location: 3 }))?.data).toBe(`${CSI}57404u`)
  })

  it('leaves alone what is not for the terminal', () => {
    expect(setup(31).reports.down(event('Dead', 'KeyE', { altKey: true }))).toBeNull()
  })
})

describe('INPUT-21 an Option key that is Alt', () => {
  const pressed = (flags: number, key: string, code: string, extra: Partial<KeyEventLike> = {}): string | undefined =>
    setup(flags).reports.down(event(key, code, { altKey: true, ...extra }), true)?.data

  it.each<[string, string, string, Partial<KeyEventLike>, string]>([
    ['a letter', '∫', 'KeyB', {}, '\x1bb'],
    ['with Shift', 'ı', 'KeyB', { shiftKey: true }, '\x1bB'],
    ['with Caps Lock', 'ı', 'KeyB', { getModifierState: (name) => name === 'CapsLock' }, '\x1bB'],
    ['a sign', '≥', 'Period', {}, '\x1b.'],
    ['a sign with Shift', '˘', 'Period', { shiftKey: true }, '\x1b>'],
    ['with Ctrl', 'å', 'KeyA', { ctrlKey: true }, '\x1b\x01'],
    ['a dead key', 'Dead', 'KeyN', { keyCode: 229 }, '\x1bn'],
    ['Enter', 'Enter', 'Enter', {}, '\x1b\r'],
    ['Tab', 'Tab', 'Tab', {}, '\x1b\t'],
    ['Backspace', 'Backspace', 'Backspace', {}, '\x1b\x7f'],
    ['the arrows still go by words', 'ArrowLeft', 'ArrowLeft', {}, '\x1bb'],
  ])('sends ESC and the key: %s', (_, key, code, extra, bytes) => {
    expect(pressed(0, key, code, extra)).toBe(bytes)
  })

  it('leaves the keys of the menu and of an input method alone', () => {
    expect(pressed(0, '∫', 'KeyB', { metaKey: true })).toBeUndefined()
    expect(pressed(0, 'に', 'KeyN', { isComposing: true, keyCode: 229 })).toBeUndefined()
  })

  it('is reported as a modifier to a program that uses the kitty protocol', () => {
    expect(pressed(1, '∫', 'KeyB')).toBe(`${CSI}98;3u`)
    expect(pressed(1, '‡', 'Digit7', { shiftKey: true })).toBe(`${CSI}55;4u`)
    expect(pressed(5, '‡', 'Digit7', { shiftKey: true })).toBe(`${CSI}55:38;4u`)
    expect(pressed(31, 'Dead', 'KeyE', { keyCode: 229 }), 'without a text').toBe(`${CSI}101;3u`)
    expect(pressed(2, '∫', 'KeyB'), 'only releases were asked for').toBe('\x1bb')
  })

  it('tells of the release with the key that was pressed', () => {
    const { reports } = setup(10)
    reports.down(event('∫', 'KeyB', { altKey: true }), true)
    expect(reports.up(event('∫', 'KeyB', { altKey: true }), true)).toBe(`${CSI}98;3:3u`)
    reports.down(event('∫', 'KeyB', { altKey: true }), true)
    expect(reports.up(event('b', 'KeyB'), false), 'Option was let go first').toBe(`${CSI}98;1:3u`)
  })
})

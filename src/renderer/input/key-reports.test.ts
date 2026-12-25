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

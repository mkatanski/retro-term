import { describe, expect, it } from 'vitest'
import { BUTTON_COMMANDS, BUTTON_COUNT, DEFAULT_BUTTONS, MAX_BUTTON_TEXT, sanitizeButtons, typing } from './buttons'

describe('CTRL-09 what the programmable keys do', () => {
  it('has a factory meaning for each key', () => {
    expect(DEFAULT_BUTTONS).toHaveLength(BUTTON_COUNT)
    expect(sanitizeButtons(undefined, DEFAULT_BUTTONS)).toBe(DEFAULT_BUTTONS)
  })

  it('takes commands, texts and nothing', () => {
    const wanted = [{ command: 'copy' }, { text: 'git status', run: true }, null, { text: 'ls ', run: false }, { command: 'settings' }]
    expect(sanitizeButtons(wanted, DEFAULT_BUTTONS)).toEqual(wanted)
  })

  it('keeps the old meaning where the new one makes no sense, key by key', () => {
    const wanted = [{ command: 'rm -rf' }, 7, { command: 'button-1' }, 'ls', { text: 3 }]
    expect(sanitizeButtons(wanted, DEFAULT_BUTTONS)).toBe(DEFAULT_BUTTONS)
    expect(sanitizeButtons([null], DEFAULT_BUTTONS)).toEqual([null, ...DEFAULT_BUTTONS.slice(1)])
    expect(sanitizeButtons({ 0: null }, DEFAULT_BUTTONS)).toBe(DEFAULT_BUTTONS)
  })

  it('NFR-09 types one line without control characters and of a bounded length', () => {
    const [first, second] = sanitizeButtons([{ text: 'a\rb\x1b[A\u2028c', run: false }, { text: 'x'.repeat(9999), run: true }], DEFAULT_BUTTONS)
    expect(first).toEqual({ text: 'ab[Ac', run: false })
    expect(second).toEqual({ text: 'x'.repeat(MAX_BUTTON_TEXT), run: true })
    expect(sanitizeButtons([{ text: '\n' }], DEFAULT_BUTTONS)[0]).toBeNull()
  })

  it('does nothing with a text of blanks, and never types half a letter', () => {
    expect(sanitizeButtons([{ text: '   ', run: true }], DEFAULT_BUTTONS)[0]).toBeNull()
    expect(typing('  ls ', false)).toEqual({ text: '  ls ', run: false })
    const [long] = sanitizeButtons([{ text: `${'x'.repeat(MAX_BUTTON_TEXT - 1)}😀`, run: true }], DEFAULT_BUTTONS)
    expect(long).toEqual({ text: 'x'.repeat(MAX_BUTTON_TEXT - 1), run: true })
  })

  it('keeps its identity while nothing changes', () => {
    const base = sanitizeButtons([null, { text: 'ls', run: true }], DEFAULT_BUTTONS)
    expect(sanitizeButtons(structuredClone(base), base)).toBe(base)
  })

  it('cannot press itself', () => {
    expect(BUTTON_COMMANDS).toContain('drop-down')
    expect(BUTTON_COMMANDS.some((id) => id.startsWith('button-'))).toBe(false)
  })
})

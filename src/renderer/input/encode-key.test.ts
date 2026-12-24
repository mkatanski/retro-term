import { describe, expect, it } from 'vitest'
import { DEFAULT_MODES } from '../terminal/modes'
import { encodeKey, type KeyLike } from './encode-key'

const ESC = '\x1b'
const application = { ...DEFAULT_MODES, applicationCursor: true }

const MODIFIER_FLAGS = { C: 'ctrlKey', A: 'altKey', S: 'shiftKey', M: 'metaKey' } as const

/** `press('C-S-a')`: the modifiers C, A, S, M (Cmd), then the DOM `key`. */
function press(chord: string, extra: Partial<KeyLike> = {}): KeyLike {
  const match = /^((?:[CASM]-)*)(.+)$/su.exec(chord)
  const flags = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false }
  for (const letter of (match?.[1] ?? '').replaceAll('-', '')) {
    flags[MODIFIER_FLAGS[letter as keyof typeof MODIFIER_FLAGS]] = true
  }
  return { key: match?.[2] ?? '', code: '', keyCode: 0, isComposing: false, ...flags, ...extra }
}

const table = (rows: readonly (readonly [string, string])[]): [string, string][] => rows.map(([chord, bytes]) => [chord, bytes])

describe('encodeKey: INPUT-01 text and control characters', () => {
  it.each(table([
    ['a', 'a'], ['S-A', 'A'], ['1', '1'], ['S-!', '!'], [' ', ' '], ['-', '-'], ['ł', 'ł'], ['漢', '漢'], ['😀', '😀'],
    ['Enter', '\r'], ['C-Enter', '\r'], ['Tab', '\t'], ['S-Tab', `${ESC}[Z`],
    ['Escape', ESC], ['Backspace', '\x7f'], ['S-Backspace', '\x7f'], ['C-Backspace', '\b'],
  ]))('%s', (chord, bytes) => {
    expect(encodeKey(press(chord), DEFAULT_MODES)).toBe(bytes)
  })

  it('maps Ctrl+A to Ctrl+Z to 0x01 to 0x1A, with and without Shift', () => {
    for (let index = 1; index <= 26; index += 1) {
      const letter = String.fromCharCode(96 + index)
      const control = String.fromCharCode(index)
      expect(encodeKey(press(`C-${letter}`), DEFAULT_MODES)).toBe(control)
      expect(encodeKey(press(`C-S-${letter.toUpperCase()}`), DEFAULT_MODES)).toBe(control)
    }
  })

  it.each(table([
    ['C- ', '\0'], ['C-@', '\0'], ['C-2', '\0'], ['C-[', ESC], ['C-3', ESC], ['C-\\', '\x1c'], ['C-4', '\x1c'],
    ['C-]', '\x1d'], ['C-5', '\x1d'], ['C-^', '\x1e'], ['C-6', '\x1e'], ['C-_', '\x1f'], ['C-/', '\x1f'], ['C-7', '\x1f'],
    ['C-?', '\x7f'], ['C-8', '\x7f'], ['C-1', '1'], ['C-;', ';'],
  ]))('%s', (chord, bytes) => {
    expect(encodeKey(press(chord), DEFAULT_MODES)).toBe(bytes)
  })

  it('finds the control letter by position on a layout without Latin letters', () => {
    expect(encodeKey(press('C-с', { code: 'KeyC' }), DEFAULT_MODES)).toBe('\x03')
  })

  it('sends the plain control character for Ctrl+Option+letter, because Option is not Meta', () => {
    expect(encodeKey(press('C-A-ć', { code: 'KeyC' }), DEFAULT_MODES)).toBe('\x03')
  })
})

describe('encodeKey: INPUT-01 cursor and editing keys', () => {
  it.each(table([
    ['ArrowUp', '[A'], ['ArrowDown', '[B'], ['ArrowRight', '[C'], ['ArrowLeft', '[D'], ['Home', '[H'], ['End', '[F'],
    ['Insert', '[2~'], ['Delete', '[3~'], ['PageUp', '[5~'], ['PageDown', '[6~'],
  ]))('%s in normal mode', (key, sequence) => {
    expect(encodeKey(press(key), DEFAULT_MODES)).toBe(ESC + sequence)
  })

  it.each(table([
    ['ArrowUp', 'OA'], ['ArrowDown', 'OB'], ['ArrowRight', 'OC'], ['ArrowLeft', 'OD'], ['Home', 'OH'], ['End', 'OF'],
    ['Delete', '[3~'], ['PageUp', '[5~'],
  ]))('%s in application mode', (key, sequence) => {
    expect(encodeKey(press(key), application)).toBe(ESC + sequence)
  })

  it.each([
    ['S-', 2], ['A-S-', 4], ['C-', 5], ['C-S-', 6], ['C-A-', 7], ['C-A-S-', 8],
  ])('modifiers %s become parameter %i in both modes', (prefix, parameter) => {
    for (const modes of [DEFAULT_MODES, application]) {
      expect(encodeKey(press(`${prefix}ArrowUp`), modes)).toBe(`${ESC}[1;${parameter}A`)
      expect(encodeKey(press(`${prefix}ArrowLeft`), modes)).toBe(`${ESC}[1;${parameter}D`)
      expect(encodeKey(press(`${prefix}End`), modes)).toBe(`${ESC}[1;${parameter}F`)
      expect(encodeKey(press(`${prefix}Delete`), modes)).toBe(`${ESC}[3;${parameter}~`)
      expect(encodeKey(press(`${prefix}PageDown`), modes)).toBe(`${ESC}[6;${parameter}~`)
    }
  })

  it('reports Option with the vertical arrows as modifier 3', () => {
    expect(encodeKey(press('A-ArrowUp'), DEFAULT_MODES)).toBe(`${ESC}[1;3A`)
    expect(encodeKey(press('A-ArrowDown'), application)).toBe(`${ESC}[1;3B`)
  })

  it.each([
    ['F1', 'OP', '[1;2P'], ['F2', 'OQ', '[1;2Q'], ['F3', 'OR', '[1;2R'], ['F4', 'OS', '[1;2S'],
    ['F5', '[15~', '[15;2~'], ['F6', '[17~', '[17;2~'], ['F7', '[18~', '[18;2~'], ['F8', '[19~', '[19;2~'],
    ['F9', '[20~', '[20;2~'], ['F10', '[21~', '[21;2~'], ['F11', '[23~', '[23;2~'], ['F12', '[24~', '[24;2~'],
  ])('%s, plain and with Shift', (key, plain, shifted) => {
    expect(encodeKey(press(key), DEFAULT_MODES)).toBe(ESC + plain)
    expect(encodeKey(press(`S-${key}`), DEFAULT_MODES)).toBe(ESC + shifted)
  })
})

describe('encodeKey: INPUT-02 Option types what the layout gives', () => {
  it.each([...'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ€∂ß„”–'])('Option+letter gives %s, with no escape sequence', (char) => {
    const shiftKey = char !== char.toLowerCase()
    expect(encodeKey(press(`A-${char}`, { shiftKey, code: 'KeyA' }), DEFAULT_MODES)).toBe(char)
    expect(encodeKey(press(`A-${char}`, { shiftKey, code: 'KeyA' }), application)).toBe(char)
  })
})

describe('encodeKey: INPUT-04 word and line movement', () => {
  it.each(table([
    ['A-ArrowLeft', `${ESC}b`], ['A-ArrowRight', `${ESC}f`], ['A-Backspace', `${ESC}\x7f`], ['A-Enter', `${ESC}\r`],
    ['M-ArrowLeft', '\x01'], ['M-ArrowRight', '\x05'], ['M-Backspace', '\x15'],
  ]))('%s', (chord, bytes) => {
    expect(encodeKey(press(chord), DEFAULT_MODES)).toBe(bytes)
    expect(encodeKey(press(chord), application)).toBe(bytes)
  })

  it('sends a line feed for Shift+Enter: Enter for a shell, a new line in Claude Code', () => {
    expect(encodeKey(press('S-Enter'), DEFAULT_MODES)).toBe('\n')
  })
})

describe('encodeKey: keys that are not ours', () => {
  it.each([
    'M-c', 'M-v', 'M-a', 'M-k', 'M-=', 'M--', 'M-0', 'M-1', 'S-M-E', 'S-M-S', 'S-M-K', 'M-m', 'M-w', 'M-q', 'M-ArrowUp', 'M-Enter',
    'S-M-ArrowLeft', 'C-M-f', 'M-F1',
    'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'F13', 'AudioVolumeUp', 'Unidentified',
  ])('leaves %s to the menu and the browser', (chord) => {
    expect(encodeKey(press(chord), DEFAULT_MODES)).toBeNull()
  })

  it('INPUT-03 leaves dead keys and everything during composition to the textarea', () => {
    expect(encodeKey(press('A-Dead', { code: 'KeyE' }), DEFAULT_MODES)).toBeNull()
    for (const key of ['Enter', 'Backspace', 'ArrowLeft', 'e', 'Process']) {
      expect(encodeKey(press(key, { isComposing: true }), DEFAULT_MODES)).toBeNull()
    }
  })

  it('INPUT-03 leaves the keystroke that opens a composition to the IME', () => {
    expect(encodeKey(press('n', { keyCode: 229 }), DEFAULT_MODES)).toBeNull()
  })
})

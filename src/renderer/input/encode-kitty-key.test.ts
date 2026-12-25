import { describe, expect, it } from 'vitest'
import { DEFAULT_MODES } from '../terminal/modes'
import { encodeKey } from './encode-key'
import { encodeKittyKey, encodeKittyText, type KeyAction, type KittyKey } from './encode-kitty-key'
import { US_LAYOUT, type KeyboardLayout } from './keyboard-layout'

const ESC = '\x1b'
const CSI = `${ESC}[`

const MODIFIERS = { C: 'ctrlKey', A: 'altKey', S: 'shiftKey', M: 'metaKey', L: 'capsLock', N: 'numLock' } as const
const isModifier = (letter: string): letter is keyof typeof MODIFIERS => letter in MODIFIERS

const codeFor = (key: string): string => {
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`
  if (/^\d$/.test(key)) return `Digit${key}`
  return key === ' ' ? 'Space' : key
}

/** `press('C-S-a')`: the modifiers C, A, S, M (Cmd), L (caps lock) and N (num lock), then the DOM `key`. */
function press(chord: string, extra: Partial<KittyKey> = {}): KittyKey {
  const match = /^((?:[CASMLN]-)*)(.+)$/su.exec(chord)
  const flags = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, capsLock: false, numLock: false }
  for (const letter of (match?.[1] ?? '').replaceAll('-', '')) if (isModifier(letter)) flags[MODIFIERS[letter]] = true
  const key = match?.[2] ?? ''
  return { key, code: codeFor(key), keyCode: 0, isComposing: false, isNumpad: false, ...flags, ...extra }
}

const encode = (flags: number, chord: string | KittyKey, action: KeyAction = 'press', layout: KeyboardLayout = US_LAYOUT): string | null =>
  encodeKittyKey(typeof chord === 'string' ? press(chord) : chord, action, { ...DEFAULT_MODES, keyboardFlags: flags }, layout)

const cases = (rows: readonly (readonly [chord: string, sequence: string | null])[]): [string, string | null][] => rows.map(([chord, sequence]) => [chord, sequence])

const EVERY_KEY = [
  ...'aZ1!ł漢 -', 'Enter', 'Tab', 'Escape', 'Backspace', 'ArrowUp', 'ArrowLeft', 'Home', 'End', 'Insert', 'Delete', 'PageUp', 'PageDown',
  'F1', 'F3', 'F5', 'F12', 'F13', 'Shift', 'CapsLock', 'Dead', 'Unidentified', 'AudioVolumeUp',
]

describe('KBD-01 without flags', () => {
  it.each([0, 4, 16, 20])('every key is what it always was, with the flags %i too', (flags) => {
    for (const applicationCursor of [false, true]) {
      const modes = { ...DEFAULT_MODES, applicationCursor }
      for (const key of EVERY_KEY) {
        for (const held of ['', 'S-', 'C-', 'A-', 'M-', 'C-S-', 'A-S-', 'C-A-', 'L-']) {
          const event = press(held + key)
          expect(encodeKittyKey(event, 'press', { ...modes, keyboardFlags: flags }, US_LAYOUT), held + key).toBe(encodeKey(event, modes))
          expect(encodeKittyKey(event, 'repeat', { ...modes, keyboardFlags: flags }, US_LAYOUT), held + key).toBe(encodeKey(event, modes))
          expect(encodeKittyKey(event, 'release', { ...modes, keyboardFlags: flags }, US_LAYOUT), held + key).toBeNull()
        }
      }
    }
  })
})

describe('KBD-01 flag 1: keys are told apart', () => {
  it.each(cases([
    ['a', 'a'], ['S-A', 'A'], ['S-!', '!'], [' ', ' '], ['S- ', ' '], ['ł', 'ł'], ['漢', '漢'], ['L-A', 'A'],
  ]))('text stays text: %s', (chord, text) => {
    expect(encode(1, chord)).toBe(text)
    expect(encode(1, chord, 'repeat')).toBe(text)
  })

  it.each(cases([
    ['C-c', '99;5u'], ['C-S-C', '99;6u'], ['C-i', '105;5u'], ['C-m', '109;5u'], ['C-[', '91;5u'], ['C- ', '32;5u'], ['C-S- ', '32;6u'], ['C-1', '49;5u'], ['C-;', '59;5u'],
    ['Escape', '27u'], ['S-Escape', '27;2u'], ['C-A-S-Escape', '27;8u'],
  ]))('%s', (chord, sequence) => {
    expect(encode(1, chord)).toBe(`${CSI}${sequence ?? ''}`)
  })

  it('finds the key under Shift by its place: Ctrl+Shift+1 is 1, not !', () => {
    expect(encode(1, press('C-S-!', { code: 'Digit1' }))).toBe(`${CSI}49;6u`)
    const german: KeyboardLayout = (code) => (code === 'Minus' ? 'ß' : US_LAYOUT(code))
    expect(encode(1, press('C-S-?', { code: 'Minus' }), 'press', german)).toBe(`${CSI}223;6u`)
  })

  it('Ctrl+Option+C is c with two modifiers, whatever Option made of the letter', () => {
    expect(encode(1, press('C-A-ć', { code: 'KeyC' }))).toBe(`${CSI}99;7u`)
  })

  it.each(cases([
    ['ArrowUp', 'A'], ['ArrowDown', 'B'], ['ArrowRight', 'C'], ['ArrowLeft', 'D'], ['Home', 'H'], ['End', 'F'],
    ['F1', 'P'], ['F2', 'Q'], ['F3', '13~'], ['F4', 'S'], ['F5', '15~'], ['F6', '17~'], ['F7', '18~'], ['F8', '19~'], ['F9', '20~'],
    ['F10', '21~'], ['F11', '23~'], ['F12', '24~'], ['F13', '57376u'], ['F20', '57383u'],
    ['Insert', '2~'], ['Delete', '3~'], ['PageUp', '5~'], ['PageDown', '6~'], ['ContextMenu', '57363u'], ['PrintScreen', '57361u'], ['Pause', '57362u'],
    ['S-ArrowUp', '1;2A'], ['A-ArrowLeft', '1;3D'], ['A-ArrowRight', '1;3C'], ['C-A-S-End', '1;8F'], ['C-F1', '1;5P'], ['S-F3', '13;2~'], ['A-Delete', '3;3~'],
    ['L-ArrowUp', '1;65A'], ['N-F5', '15;129~'],
  ]))('%s, also when the arrows are in application mode', (chord, sequence) => {
    for (const applicationCursor of [false, true]) {
      expect(encodeKittyKey(press(chord), 'press', { applicationCursor, keyboardFlags: 1 }, US_LAYOUT)).toBe(`${CSI}${sequence ?? ''}`)
    }
  })

  it.each(['Enter', 'Tab', 'Backspace', 'S-Enter', 'S-Tab', 'A-Enter', 'A-Backspace', 'C-Backspace', 'L-Enter'])('%s keeps its bytes, so that a shell can be saved', (chord) => {
    expect(encode(1, chord)).toBe(encodeKey(press(chord), DEFAULT_MODES))
    expect(encode(3, chord, 'repeat')).toBe(encodeKey(press(chord), DEFAULT_MODES))
    expect(encode(3, chord, 'release')).toBeNull()
  })

  it('a lock is nothing that changes a letter: Ctrl+C stays Ctrl+C', () => {
    expect(encode(1, 'L-C-c')).toBe(`${CSI}99;5u`)
    expect(encode(9, 'L-C-c')).toBe(`${CSI}99;69u`)
  })

  it('keys of the keypad have numbers of their own unless they type something', () => {
    const pad = (chord: string, code: string): KittyKey => press(chord, { code, isNumpad: true })
    expect(encode(1, pad('Enter', 'NumpadEnter'))).toBe(`${CSI}57414u`)
    expect(encode(2, pad('Enter', 'NumpadEnter'))).toBe('\r')
    expect(encode(1, pad('5', 'Numpad5'))).toBe('5')
    expect(encode(1, pad('C-5', 'Numpad5'))).toBe(`${CSI}57404;5u`)
    expect(encode(8, pad('5', 'Numpad5'))).toBe(`${CSI}57404u`)
    expect(encode(24, pad('+', 'NumpadAdd'))).toBe(`${CSI}57413;;43u`)
    expect(encode(1, pad('ArrowLeft', 'Numpad4'))).toBe(`${CSI}57417u`)
    expect(encode(1, pad('Clear', 'NumLock'))).toBe(`${CSI}57360u`)
  })

  it.each(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Dead', 'Unidentified', 'Fn', 'AudioVolumeUp'])('says nothing about %s', (key) => {
    expect(encode(1, key)).toBeNull()
    expect(encode(3, key, 'release')).toBeNull()
  })
})

describe('KBD-01 flag 2: held and released', () => {
  it.each(cases([
    ['ArrowUp', '1;1:3A'], ['C-ArrowUp', '1;5:3A'], ['F5', '15;1:3~'], ['Escape', '27;1:3u'], ['a', '97;1:3u'], ['S-A', '97;2:3u'], ['C-c', '99;5:3u'],
  ]))('%s is let go', (chord, sequence) => {
    expect(encode(3, chord, 'release')).toBe(`${CSI}${sequence ?? ''}`)
    expect(encode(2, chord, 'release')).toBe(`${CSI}${sequence ?? ''}`)
    expect(encode(1, chord, 'release')).toBeNull()
  })

  it('a held key repeats', () => {
    expect(encode(3, 'ArrowUp', 'repeat')).toBe(`${CSI}1;1:2A`)
    expect(encode(3, 'C-c', 'repeat')).toBe(`${CSI}99;5:2u`)
    expect(encode(2, 'C-c', 'repeat')).toBe(`${CSI}99;5:2u`)
    expect(encode(1, 'ArrowUp', 'repeat')).toBe(`${CSI}A`)
  })

  it('alone it leaves the control characters and Escape as they are when pressed', () => {
    expect(encode(2, 'C-c')).toBe('\x03')
    expect(encode(2, 'Escape')).toBe(ESC)
    expect(encode(2, 'ArrowUp')).toBe(`${CSI}A`)
  })
})

describe('KBD-01 flag 4: what else the key could be', () => {
  it.each(cases([
    ['C-c', '99;5u'], ['C-S-C', '99:67;6u'], ['Escape', '27u'], ['C-ArrowUp', '1;5A'],
  ]))('%s', (chord, sequence) => {
    expect(encode(5, chord)).toBe(`${CSI}${sequence ?? ''}`)
  })

  it('names the key of a US keyboard at the same place when it is another one', () => {
    expect(encode(5, press('C-с', { code: 'KeyC' }))).toBe(`${CSI}1089::99;5u`)
    expect(encode(5, press('C-S-С', { code: 'KeyC' }))).toBe(`${CSI}1089:1057:99;6u`)
  })

  it('knows the sign over a digit', () => {
    expect(encode(12, press('S-!', { code: 'Digit1' }))).toBe(`${CSI}49:33;2u`)
  })
})

describe('KBD-01 flag 8: every key is a sequence', () => {
  it.each(cases([
    ['a', '97u'], ['S-A', '97;2u'], ['L-A', '97;65u'], ['N-a', '97;129u'], [' ', '32u'], ['Enter', '13u'], ['S-Enter', '13;2u'], ['Tab', '9u'], ['S-Tab', '9;2u'],
    ['Backspace', '127u'], ['A-Backspace', '127;3u'], ['Escape', '27u'], ['ArrowUp', 'A'], ['F1', 'P'], ['C-a', '97;5u'],
    ['CapsLock', '57358u'],
  ]))('%s', (chord, sequence) => {
    expect(encode(8, chord)).toBe(`${CSI}${sequence ?? ''}`)
  })

  it('Enter is let go like any other key', () => {
    expect(encode(10, 'Enter', 'release')).toBe(`${CSI}13;1:3u`)
    expect(encode(10, 'a', 'repeat')).toBe(`${CSI}97;1:2u`)
  })

  it('the modifiers are keys, on each side', () => {
    expect(encode(8, press('S-Shift', { code: 'ShiftLeft' }))).toBe(`${CSI}57441;2u`)
    expect(encode(8, press('C-Control', { code: 'ControlRight' }))).toBe(`${CSI}57448;5u`)
    expect(encode(8, press('A-Alt', { code: 'AltLeft' }))).toBe(`${CSI}57443;3u`)
    expect(encode(8, press('M-Meta', { code: 'MetaRight' }))).toBe(`${CSI}57450;9u`)
    expect(encode(10, press('Shift', { code: 'ShiftLeft' }), 'release')).toBe(`${CSI}57441;1:3u`)
  })
})

describe('KBD-01 flag 16: and the text', () => {
  it.each(cases([
    ['a', '97;;97u'], ['S-A', '97;2;65u'], ['C-a', '97;5u'], ['Enter', '13u'], [' ', '32;;32u'], ['ArrowUp', 'A'],
  ]))('%s', (chord, sequence) => {
    expect(encode(24, chord)).toBe(`${CSI}${sequence ?? ''}`)
  })

  it('comes with a repeat and not with a release', () => {
    expect(encode(26, 'a', 'repeat')).toBe(`${CSI}97;1:2;97u`)
    expect(encode(26, 'a', 'release')).toBe(`${CSI}97;1:3u`)
  })

  it('belongs to no key when an input method or a dead key made it', () => {
    expect(encodeKittyText('é', 24)).toBe(`${CSI}0;;233u`)
    expect(encodeKittyText('日本', 31)).toBe(`${CSI}0;;26085:26412u`)
    for (const flags of [0, 1, 8, 15, 16]) expect(encodeKittyText('é', flags)).toBe('é')
    expect(encodeKittyText('two\rlines', 24), 'a control character is no text').toBe('two\rlines')
    expect(encodeKittyText('', 24)).toBe('')
  })
})

describe('KBD-02 Option types what the layout gives, whatever is asked', () => {
  const polish = (letter: string, code: string): KittyKey => press(`A-${letter}`, { code, shiftKey: letter !== letter.toLowerCase() })

  it.each([1, 2, 3, 5, 7, 17])('ą is text with the flags %i', (flags) => {
    for (const letter of 'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ€„') expect(encode(flags, polish(letter, 'KeyA'))).toBe(letter)
  })

  it('with flag 8 it is its own code, and Option is used up', () => {
    expect(encode(8, polish('ą', 'KeyA'))).toBe(`${CSI}261u`)
    expect(encode(8, polish('Ą', 'KeyA'))).toBe(`${CSI}261;2u`)
    expect(encode(28, polish('ą', 'KeyA'))).toBe(`${CSI}261::97;;261u`)
    expect(encode(28, polish('Ą', 'KeyA'))).toBe(`${CSI}261:260:97;2;260u`)
    expect(encode(10, polish('ą', 'KeyA'), 'release')).toBe(`${CSI}261;1:3u`)
  })

  it('dead keys and input methods keep their keys', () => {
    for (const flags of [1, 31]) {
      expect(encode(flags, press('A-Dead', { code: 'KeyE' }))).toBeNull()
      expect(encode(flags, press('n', { keyCode: 229 }))).toBeNull()
      expect(encode(flags, press('Enter', { isComposing: true }))).toBeNull()
    }
  })

  it('Cmd with an arrow goes on editing the line, until a program wants every key', () => {
    expect(['M-ArrowLeft', 'M-ArrowRight', 'M-Backspace'].map((chord) => encode(3, chord))).toEqual(['\x01', '\x05', '\x15'])
    expect(encode(3, 'M-ArrowLeft', 'release')).toBeNull()
    expect(encode(8, 'M-ArrowLeft')).toBe(`${CSI}1;9D`)
  })

  it('reports Cmd with a key that nobody else wants', () => {
    expect(encode(1, 'M-s')).toBe(`${CSI}115;9u`)
    expect(encode(1, 'S-M-S')).toBe(`${CSI}115;10u`)
  })
})

import { describe, expect, it } from 'vitest'
import { isTyped } from './is-typed'

describe('isTyped', () => {
  it.each([
    ['a letter', 'a'],
    ['a Polish letter', 'ą'],
    ['Enter', '\r'],
    ['Ctrl+C', '\x03'],
    ['Escape', '\x1b'],
    ['an arrow', '\x1b[A'],
    ['an arrow in application mode', '\x1bOA'],
    ['Shift with an arrow', '\x1b[1;2D'],
    ['Page Up', '\x1b[5~'],
    ['Shift+Tab', '\x1b[Z'],
    ['a word back', '\x1bb'],
    ['Option+Enter', '\x1b\r'],
    ['a bracketed paste', '\x1b[200~ls\x1b[201~'],
    ['a key as a number', '\x1b[99;5u'],
    ['a key with all there is to say', '\x1b[97:65:97;2:1;65u'],
    ['a held key', '\x1b[1;1:2A'],
    ['composed text', '\x1b[0;;233u'],
  ])('CALL-01 knows %s from the user', (_, data) => {
    expect(isTyped(data)).toBe(true)
  })

  it.each([
    ['the focus coming', '\x1b[I'],
    ['the focus going', '\x1b[O'],
    ['a mouse report', '\x1b[<35;10;4M'],
    ['the release of a button', '\x1b[<0;10;4m'],
    ['an old mouse report', '\x1b[M !!'],
    ['the attributes of the device', '\x1b[?1;2c'],
    ['the position of the cursor', '\x1b[12;40R'],
    ['the status', '\x1b[0n'],
    ['the size of the window', '\x1b[8;24;80t'],
    ['a mode', '\x1b[?2026;2$y'],
    ['a colour', '\x1b]11;rgb:0000/0000/0000\x07'],
    ['a string of the terminal', '\x1bP1$r0m\x1b\\'],
    ['an answer about pictures', '\x1b_Gi=1;OK\x1b\\'],
    ['how keys are reported', '\x1b[?31u'],
    ['the end of an arrow', '\x1b[1;1:3A'],
    ['the end of a letter', '\x1b[97;1:3u'],
    ['a modifier alone', '\x1b[57441;2u'],
    ['caps lock', '\x1b[57358;65u'],
    ['nothing', ''],
  ])('CALL-01 knows %s from the terminal', (_, data) => {
    expect(isTyped(data)).toBe(false)
  })
})

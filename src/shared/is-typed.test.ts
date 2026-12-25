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
    ['nothing', ''],
  ])('CALL-01 knows %s from the terminal', (_, data) => {
    expect(isTyped(data)).toBe(false)
  })
})

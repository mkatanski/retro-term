import { describe, expect, it } from 'vitest'
import type { MouseMode } from '../terminal/modes'
import { encodeMouse, type MouseLike } from './encode-mouse'

const event = (patch: Partial<MouseLike>): MouseLike => ({
  action: 'press', button: 0, col: 4, row: 9, shiftKey: false, altKey: false, ctrlKey: false, ...patch,
})
const sgr = (mouse: MouseMode) => ({ mouse, sgrMouse: true })
const legacy = (mouse: MouseMode) => ({ mouse, sgrMouse: false })

const PRESS = event({})
const RELEASE = event({ action: 'release' })
const DRAG = event({ action: 'move' })
const HOVER = event({ action: 'move', button: null })
const WHEEL_UP = event({ action: 'wheel-up', button: null })
const WHEEL_DOWN = event({ action: 'wheel-down', button: null })

describe('encodeMouse INPUT-09: SGR (1006)', () => {
  it.each([
    ['press', PRESS, '\x1b[<0;5;10M'],
    ['release', RELEASE, '\x1b[<0;5;10m'],
    ['middle press', event({ button: 1 }), '\x1b[<1;5;10M'],
    ['right release', event({ button: 2, action: 'release' }), '\x1b[<2;5;10m'],
    ['drag', DRAG, '\x1b[<32;5;10M'],
    ['right drag', event({ action: 'move', button: 2 }), '\x1b[<34;5;10M'],
    ['hover', HOVER, '\x1b[<35;5;10M'],
    ['wheel up', WHEEL_UP, '\x1b[<64;5;10M'],
    ['wheel down', WHEEL_DOWN, '\x1b[<65;5;10M'],
    ['Shift', event({ shiftKey: true }), '\x1b[<4;5;10M'],
    ['Option', event({ altKey: true }), '\x1b[<8;5;10M'],
    ['Ctrl', event({ ctrlKey: true }), '\x1b[<16;5;10M'],
    ['a far cell', event({ col: 299, row: 149 }), '\x1b[<0;300;150M'],
  ])('%s', (_name, mouse, expected) => {
    expect(encodeMouse(mouse, sgr('any'))).toBe(expected)
  })
})

describe('encodeMouse INPUT-09: legacy encoding', () => {
  const bytes = (code: number, col: number, row: number): string => `\x1b[M${String.fromCharCode(code + 32, col + 33, row + 33)}`

  it.each([
    ['press', PRESS, bytes(0, 4, 9)],
    ['release loses its button', event({ action: 'release', button: 2 }), bytes(3, 4, 9)],
    ['drag', DRAG, bytes(32, 4, 9)],
    ['wheel up', WHEEL_UP, bytes(64, 4, 9)],
    ['column 223', event({ col: 222, row: 0 }), '\x1b[M \xff!'],
  ])('%s', (_name, mouse, expected) => {
    expect(encodeMouse(mouse, legacy('any'))).toBe(expected)
  })

  it('cannot express anything past column or row 223', () => {
    expect(encodeMouse(event({ col: 223 }), legacy('any'))).toBeNull()
    expect(encodeMouse(event({ row: 223 }), legacy('any'))).toBeNull()
  })
})

describe('encodeMouse INPUT-09: what each mode reports', () => {
  const reported = (mode: MouseMode): string[] =>
    Object.entries({ PRESS, RELEASE, DRAG, HOVER, WHEEL_UP }).filter(([, mouse]) => encodeMouse(mouse, sgr(mode)) !== null).map(([name]) => name)

  it('covers 9, 1000, 1002 and 1003', () => {
    expect(reported('none')).toEqual([])
    expect(reported('x10')).toEqual(['PRESS'])
    expect(reported('normal')).toEqual(['PRESS', 'RELEASE', 'WHEEL_UP'])
    expect(reported('button')).toEqual(['PRESS', 'RELEASE', 'DRAG', 'WHEEL_UP'])
    expect(reported('any')).toEqual(['PRESS', 'RELEASE', 'DRAG', 'HOVER', 'WHEEL_UP'])
  })

  it('sends no modifiers in mode 9', () => {
    expect(encodeMouse(event({ ctrlKey: true, altKey: true }), legacy('x10'))).toBe('\x1b[M %*')
  })
})

import { describe, expect, it } from 'vitest'
import { copyActionOf, type CopyKey } from './copy-keys'

const press = (key: string, init: Partial<CopyKey> = {}): ReturnType<typeof copyActionOf> =>
  copyActionOf({ key, code: '', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...init })
const move = (motion: string, isSelecting = false): unknown => ({ kind: 'move', motion, isSelecting })

describe('SEL-02 the keys of copy mode', () => {
  it.each([
    ['h', 'left'], ['j', 'down'], ['k', 'up'], ['l', 'right'], ['w', 'word'], ['b', 'word-back'], ['e', 'word-end'],
    ['0', 'line-start'], ['^', 'line-text'], ['$', 'line-end'], ['g', 'top'], ['G', 'bottom'],
    ['ArrowLeft', 'left'], ['ArrowDown', 'down'], ['ArrowUp', 'up'], ['ArrowRight', 'right'],
  ])('%s moves: %s', (key, motion) => {
    expect(press(key)).toEqual(move(motion))
  })

  it('the arrows with Option and Cmd go by words and lines, and Shift selects', () => {
    expect(press('ArrowLeft', { altKey: true })).toEqual(move('word-back'))
    expect(press('ArrowRight', { altKey: true })).toEqual(move('word-end'))
    expect(press('ArrowLeft', { metaKey: true })).toEqual(move('line-start'))
    expect(press('ArrowRight', { metaKey: true })).toEqual(move('line-end'))
    expect(press('ArrowDown', { shiftKey: true })).toEqual(move('down', true))
    expect(press('ArrowRight', { shiftKey: true, altKey: true })).toEqual(move('word-end', true))
    expect(press('ArrowLeft', { shiftKey: true, metaKey: true })).toEqual(move('line-start', true))
  })

  it('pages, prompts and matches', () => {
    expect(press('u', { ctrlKey: true })).toEqual({ kind: 'page', pages: -0.5 })
    expect(press('d', { ctrlKey: true })).toEqual({ kind: 'page', pages: 0.5 })
    expect(press('PageUp')).toEqual({ kind: 'page', pages: -1 })
    expect(press('PageDown')).toEqual({ kind: 'page', pages: 1 })
    expect(press('[')).toEqual({ kind: 'prompt', direction: -1 })
    expect(press(']')).toEqual({ kind: 'prompt', direction: 1 })
    for (const key of ['n', 'Enter']) expect(press(key)).toEqual({ kind: 'match', direction: -1 })
    expect(press('N', { shiftKey: true })).toEqual({ kind: 'match', direction: 1 })
    expect(press('Enter', { shiftKey: true })).toEqual({ kind: 'match', direction: 1 })
  })

  it('selecting, copying and leaving', () => {
    expect(press('v')).toEqual({ kind: 'select', unit: 'character' })
    expect(press('V', { shiftKey: true })).toEqual({ kind: 'select', unit: 'line' })
    expect([press('o'), press('y'), press('Y', { shiftKey: true }), press('/'), press('Escape'), press('q')].map((action) => action?.kind))
      .toEqual(['swap', 'copy', 'copy-line', 'find', 'leave', 'leave'])
  })

  it('takes the place of the key where the layout has no Latin letters', () => {
    expect(press('о', { code: 'KeyJ' })).toEqual(move('down'))
    expect(press('Н', { code: 'KeyY', shiftKey: true })).toEqual({ kind: 'copy-line' })
    expect(press('ż', { code: 'KeyZ', altKey: true })).toBeNull()
    expect(press('[', { code: 'Digit5', altKey: true }), 'Option makes it on a German keyboard').toEqual({ kind: 'prompt', direction: -1 })
  })

  it('leaves the shortcuts of the menu and what it does not know alone', () => {
    for (const key of ['c', 'v', 'y', 'n']) expect(press(key, { metaKey: true })).toBeNull()
    expect([press('x'), press('Tab'), press('c', { ctrlKey: true }), press('F5'), press('Shift'), press('Dead')]).toEqual(Array.from({ length: 6 }, () => null))
  })
})

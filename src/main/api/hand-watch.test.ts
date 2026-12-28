import { describe, expect, it } from 'vitest'
import { HandWatch, readingsOf } from './hand-watch'

const mayBeOrder = (data: string): boolean => readingsOf(data).some(({ kind }) => kind === 'order')

describe('REMOTE-43 what the user types may be an order to tmux', () => {
  it('is none when it is text, Enter, Backspace, an arrow, or what the terminal says by itself', () => {
    const harmless = ['a', 'zażółć 🙂', '\r', '\t', '\x7f', '\x1b[A', '\x1bOD', 'ls -la\r', '\x1b[I', '\x1b[O', '\x1b[?62;22c', '\x1b[>0;276;0c', '\x1b[?2026;2$y',
      '\x1b]11;rgb:0000/0000/0000\x1b\\', '\x1bP>|retro\x1b\\', '\x1b[<35;10;5M', '', 'x'.repeat(1_000_000)]
    for (const data of harmless) expect(mayBeOrder(data), JSON.stringify(data.slice(0, 20))).toBe(false)
  })

  it('may be one when it is a control character, Option with a letter, a click, or a key with a modifier', () => {
    const orders = ['\x02', '\x01', '\x08', '\n', '\x0c', '\x1b', '\x1bh', '\x1b[1;3D', '\x1b[<0;10;5M', '\x1b[<64;10;5M', '\x1b[M !!', '\x1b[11~', '\x1b[5~', '\x1b[98;5u', 'ab\x02', '\x1b]52;c;', '\x9b1A']
    for (const data of orders) expect(mayBeOrder(data), JSON.stringify(data)).toBe(true)
  })

  it('goes on with the next key, however late, and with arrows for a second', () => {
    let now = 0
    const hand = new HandWatch(() => now)
    const type = (at: number, data: string): readonly string[] => {
      now = at
      return hand.typed(data).map(({ kind, isFirst, isRepeat }) => `${kind}${isFirst ? ' first' : ''}${isRepeat ? ' again' : ''}`)
    }
    expect(type(1, 'a')).toEqual(['key'])
    expect(type(2, '\x02')).toEqual(['order first'])
    expect(hand.isOpen).toBe(true)
    expect(type(60, 'o')).toEqual(['order'])
    expect([hand.isOpen, hand.orderedAt]).toEqual([false, 60])
    expect(type(60.5, 'l')).toEqual(['key'])
    expect(type(60.8, '\x1b[C')).toEqual(['key again'])
    expect(type(61.5, '\x1b[C')).toEqual(['key again'])
    expect(type(63, '\x1b[C')).toEqual(['key'])
    expect(hand.typedAt).toBe(63)
  })

  it('remembers the last things for a program that has not opened yet, and says when that is not all', () => {
    const hand = new HandWatch(() => 7)
    hand.typed('ab')
    const { count } = hand
    hand.typed('\x02')
    expect(hand.since(count)).toMatchObject([{ at: 7, unit: { kind: 'order' } }])
    expect(hand.since(hand.count)).toEqual([])
    hand.typed('x'.repeat(1_000))
    expect(hand.since(count)).toBeNull()
  })
})

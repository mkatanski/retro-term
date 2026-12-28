import type { Typed } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { HandWatch, readingsOf } from './hand-watch'
import { StreamPane } from './stream-pane'

const CLICK = ['\x1b[<0;5;5M', '\x1b[<0;5;5m'] as const

/** A pane whose program has got `hi` at 1 and has answered at `answeredAt`, the user, and what the program counts. */
function stand(answeredAt = 1.01) {
  let now = answeredAt
  const hand = new HandWatch(() => now)
  const pane = new StreamPane({ now: () => now, givenAt: 1, answeredAt })
  const told = { keys: 0, orders: 0 }
  const got = (keys = 0, orders = 0, receipt: string | null = null): Typed => {
    told.keys += keys
    told.orders += orders
    return { ...told, receipt }
  }
  let tries = 0
  const at = (time: number): StreamPane => { now = time; return pane }
  /** The program says what has reached it. When an empty line is tried then, that reaches it as well, and it says so at once. */
  const reach = (time: number, keys = 0, orders = 0): StreamPane => {
    at(time).heard(got(keys, orders))
    if (pane.wantsTry) {
      tries += 1
      pane.said([`try${tries}`])
      pane.heard(got(0, 0, `try${tries}`))
    }
    return pane
  }
  return {
    got, at, reach,
    type: (...data: readonly string[]): void => { for (const one of data) for (const unit of hand.typed(one)) pane.typed(unit) },
  }
}

describe('REMOTE-43 whether the pane of a program gets what we type', () => {
  it('does once the program has got our hi, for as long as nobody gives an order to tmux', () => {
    const { at, type } = stand()
    expect(at(1.1).talk).toBe('yes')
    at(20)
    type('text\r')
    expect(at(20).talk).toBe('yes')
    type('\x02')
    expect(at(20.1).talk).toBe('later')
    expect(at(21.5).talk).toBe('no')
  })

  it('says nothing into a prefix, a menu or a popup that waits for its key, although the marks are there and the cursor between them', () => {
    const { at, type, got, reach } = stand()
    at(2).found('active')
    type('\x02')
    for (const time of [3, 4, 60]) {
      at(time).heard(got())
      expect(at(time).talk).not.toBe('yes')
    }
    // Ctrl+B > opens a menu, and its keys do not get to the program either.
    type('>', 'x')
    at(70).heard(got())
    expect(at(70).talk).not.toBe('yes')
    type('a')
    expect(reach(71, 1).talk).toBe('yes')
  })

  it('takes no key for a proof that was typed before the order, however late it is told', () => {
    const { at, type, got, reach } = stand()
    at(2).found('active')
    type('a', 'b', '\x02', 'P')
    at(2.7).heard(got(1))
    expect(at(2.7).talk).not.toBe('yes')
    at(2.9).heard(got(1))
    expect(at(2.9).talk).not.toBe('yes')
    // The line was dead in between.
    at(6.5).heard(got())
    type('c')
    at(6.6).heard(got())
    expect(at(6.6).talk).not.toBe('yes')
    expect(reach(6.7, 1).talk).toBe('yes')
  })

  it('does not wait for keys that have gone to somebody else', () => {
    const { at, type, got, reach } = stand()
    at(2).found('active')
    type('\x02', 'o')
    at(2.02).found('seen')
    at(3)
    type('a long line for the shell\r')
    at(9)
    type('\x02', 'o')
    at(9.02).found('active')
    expect(reach(9.5).talk).toBe('yes')
    type('\x1b[5~')
    type('x')
    at(10).heard(got(0, 1))
    expect(at(10).talk).toBe('later')
    type('y')
    expect(reach(10.1, 1).talk).toBe('yes')
  })

  it('one letter is enough when the user comes back from another pane or a menu, where the keys before have gone', () => {
    const { at, type, got, reach } = stand()
    type('\x02', 'o')
    at(3)
    type('some words for the shell\r')
    at(3.1).heard(got())
    type('\x02', 'o')
    at(3.2)
    type('k')
    expect(reach(3.3, 1).talk).toBe('yes')
  })

  it('but not when the program was only too busy to tell of them', () => {
    const { at, type, got } = stand()
    at(1.9).heard(got())
    at(2)
    type('a', '\x02', 'P')
    at(5).heard(got(1))
    expect(at(5).wantsTry).toBe(false)
  })

  it('at once when the program has got the very key that might have been an order, such as Esc, and what came behind it', () => {
    const { at, type, got, reach } = stand()
    at(2).found('active')
    type('\x1b')
    expect(reach(2.02, 0, 1).talk).toBe('yes')
    type('a')
    expect(reach(2.05, 0, 1).talk).toBe('yes')
    // And one that it has not got is still an order.
    at(4)
    type('\x1b', '\x02')
    at(4.1).heard(got(0, 1))
    expect(at(4.1).talk).toBe('later')
  })

  it('a game that is played by mouse gets its keys, in whatever pieces the clicks arrive, and whatever word was lost', () => {
    const { at, type, got, reach } = stand()
    at(2).found('active')
    type(...CLICK)
    expect(reach(2.2, 0, 2).talk).toBe('yes')
    at(5)
    type(...CLICK, '\x1b[<32;6;5M', '\x1b[<32;7;5M', '\x1b[<35;8;5M', ...CLICK)
    // Nobody has heard of the first of them.
    got(0, 2)
    at(5.2).heard(got(0, 2))
    expect(at(5.2).talk).toBe('later')
    expect(reach(5.3, 0, 2).talk).toBe('yes')
  })

  it('while arrows are played behind an Esc', () => {
    const { at, type, reach } = stand()
    at(2).found('active')
    type('\x1b')
    reach(2.05, 0, 1)
    // Whatever comes right behind it may belong to it.
    at(2.1)
    type('\x1b[D')
    reach(2.12, 0, 1)
    for (let time = 2.2; time < 3; time += 0.2) {
      at(time)
      type('\x1b[D')
      expect(at(time).talk).toBe('yes')
    }
  })

  it('goes by its marks once they were seen', () => {
    const { at, got } = stand()
    at(2).found('gone')
    expect(at(2).talk).toBe('yes')
    at(2).found('active')
    expect(at(2).talk).toBe('yes')
    // Somebody else on the same session may change the pane, too.
    at(3).found('seen')
    expect(at(3.3).talk).toBe('no')
    at(3.3).heard(got(1))
    expect(at(3.3).talk).toBe('no')
    at(4).found('active')
    expect(at(4).talk).toBe('yes')
  })

  it('says nothing while its marks are gone for a moment, as when a game prints a line, but does not take that for leaving', () => {
    const { at } = stand()
    at(2).found('active')
    at(3).found('gone')
    expect(at(3.03).talk).toBe('later')
    at(3.04).found('active')
    expect(at(3.04).talk).toBe('yes')
    at(4).found('gone')
    at(4.1).found('seen')
    expect(at(4.2).talk).toBe('later')
    expect(at(4.3).talk).toBe('no')
  })

  it('REMOTE-44 does without a key when its window or pane comes back: no menu and no popup does that', () => {
    const { at, type, got, reach } = stand()
    at(2).found('active')
    type('\x02', 'c')
    at(2.02).found('gone')
    at(9)
    type('ls\r', '\x02', '0')
    at(9.02).found('active')
    at(9.1).heard(got())
    expect(at(9.1).talk).toBe('later')
    expect(reach(9.4).talk).toBe('yes')
    // An arrow may still repeat the order that has brought it back.
    type('\x1b[C')
    expect(at(9.5).talk).toBe('later')
  })

  it('REMOTE-44 the same with a click there and a click back, whose button comes up again when the pane is active already', () => {
    const { at, type, reach } = stand()
    at(2).found('active')
    type('\x1b[<0;70;5M')
    at(2.01).found('seen')
    type('\x1b[<0;70;5m')
    at(9)
    type('\x1b[<0;5;5M')
    at(9.01).found('active')
    at(9.08)
    type('\x1b[<0;5;5m')
    expect(reach(11).talk).toBe('yes')
  })

  it('takes neither the flicker of a popup that opens for a pane that comes back, nor marks that a game has just taken away', () => {
    const popup = stand()
    popup.at(2).found('active')
    popup.type('\x02', 'p')
    popup.at(2.01).found('seen')
    popup.at(2.03).found('active')
    popup.at(4).heard(popup.got())
    expect(popup.at(4).talk).not.toBe('yes')
    const line = stand()
    line.at(2).found('active')
    line.at(3).found('gone')
    line.at(3.01)
    line.type('\x1b[15~')
    line.at(3.02).found('active')
    line.at(3.5).heard(line.got())
    expect(line.at(3.5).talk).not.toBe('yes')
  })

  it('REMOTE-44 counts how long its marks are gone, but not before they were there', () => {
    const { at } = stand()
    at(2).found('gone')
    expect(at(9).goneFor).toBe(0)
    at(9).found('active')
    at(10).found('gone')
    at(12).found('gone')
    expect(at(13).goneFor).toBe(3)
    at(13).found('seen')
    expect(at(14).goneFor).toBe(0)
  })

  it('takes every sign for no more than a reason to try one empty line, and only its receipt for a proof', () => {
    const { at, type, got } = stand()
    // The user is in the pane beside it, and opens a menu there that lies over the game and has the cursor.
    at(2).found('active')
    at(3).found('seen')
    at(9)
    type('\x02', '<')
    at(9.02).found('active')
    at(9.5).heard(got())
    expect([at(9.5).wantsTry, at(9.5).talk]).toEqual([true, 'later'])
    at(9.5).said(['aaaaaaaa'])
    for (const time of [10, 11, 12]) {
      at(time).heard(got())
      expect([at(time).wantsTry, at(time).talk]).toEqual([false, 'later'])
    }
    at(13).heard(got())
    expect([at(13).wantsTry, at(13).talk, at(13).hasLost]).toEqual([false, 'no', false])
    // The same sign is not good for a second one. A new one is, but later each time.
    at(30).heard(got())
    expect(at(30).wantsTry).toBe(false)
    type('a')
    at(31).heard(got(1))
    expect(at(31).wantsTry).toBe(true)
    at(31).said(['bbbbbbbb'])
    at(31.1).heard(got(0, 0, 'bbbbbbbb'))
    expect(at(31.1).talk).toBe('yes')
  })

  it('a receipt from before an order proves nothing about what comes behind it', () => {
    const { at, type, got } = stand()
    at(2).said(['aaaaaaaa'])
    type('\x02')
    at(2.1).heard(got(0, 0, 'aaaaaaaa'))
    expect(at(2.1).talk).toBe('later')
  })

  it('knows that something was lost when its receipt does not come back, and tries with an empty line again', () => {
    const { at, got } = stand()
    at(2).heard(got())
    at(2).said(['11111111', '22222222'])
    at(3).said(['33333333'])
    at(3).heard(got(0, 0, '22222222'))
    for (const time of [4, 5, 6, 7, 8.2]) at(time).heard(got())
    expect([at(8.2).hasLost, at(8.2).talk]).toEqual([false, 'yes'])
    at(8.4).heard(got(5, 5, '44444444'))
    expect([at(8.4).hasLost, at(8.4).talk, at(8.4).wantsTry]).toEqual([true, 'no', false])
    at(11.5).heard(got())
    expect(at(11.5).wantsTry).toBe(true)
  })

  it('but not in a pause of the line or of the program, and nobody gets around it by speaking seldom', () => {
    const { at, got } = stand()
    at(2).said(['11111111'])
    at(4.9).heard(got())
    expect(at(4.9).hasLost).toBe(false)
    at(5.5).heard(got(0, 0, '11111111'))
    expect([at(20).hasLost, at(20).talk]).toEqual([false, 'yes'])
    const liar = stand()
    liar.at(2).said(['11111111'])
    let found = Number.POSITIVE_INFINITY
    for (let time = 3.6; time < 30; time += 1.6) {
      liar.at(time).heard(liar.got())
      if (liar.at(time).hasLost) found = Math.min(found, time)
    }
    expect(found).toBeLessThan(16)
  })

  it('knows nothing any more when too much was typed to remember', () => {
    const { at, got } = stand()
    at(2).lose()
    at(3).heard(got(0, 500))
    expect(at(3).talk).not.toBe('yes')
  })
})

describe('REMOTE-43 what is typed, taken apart', () => {
  it('is the same however it is cut, and counts single keys', () => {
    const count = (...data: readonly string[]): readonly [keys: number, orders: number] => {
      const hand = new HandWatch(() => 0)
      const units = data.flatMap((one) => hand.typed(one))
      return [units.filter(({ kind }) => kind === 'key').length, units.filter(({ kind }) => kind === 'order').length]
    }
    expect(count('ab\r')).toEqual([3, 0])
    expect(count('zażółć 🙂\t\x7f')).toEqual([10, 0])
    expect(count('\x02x')).toEqual([0, 2])
    expect(count('\x02', 'x', 'y')).toEqual([1, 2])
    expect(count(...CLICK)).toEqual([0, 2])
    expect(count(CLICK.join('') + 'a')).toEqual([1, 2])
    // tmux asks for the brackets of a paste itself, and passes them on only to those who want them.
    expect(count('\x1b[200~two words\x1b[201~', 'a')).toEqual([10, 0])
    // The right button may open a menu.
    expect(count('\x1b[<2;5;5M', '\x1b[<2;5;5m', 'a')).toEqual([1, 2])
    expect(count('\x1b[I\x1b[?62;22c\x1b]11;rgb:0/0/0\x07a')).toEqual([1, 0])
    expect(count('\x1bh', '\x1b[1;3D', '\x1bOP')).toEqual([0, 3])
    expect(count('\x1b\x1b')).toEqual([0, 2])
    expect(readingsOf('x'.repeat(300_000))).toHaveLength(300_000)
  })
})

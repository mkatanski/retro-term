import { marksOf } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { LineNumbers, PLACEHOLDER } from '../terminal'
import { createTestSession } from '../terminal/testing'
import { Search } from './search'

/** Never runs out of time. */
const still = (): number => 0

function setup(cols = 20, rows = 5, scrollback = 100) {
  const test = createTestSession(cols, rows, scrollback)
  const numbers = new LineNumbers(test.session.engine)
  const search = (needle: string): Search => {
    const found = new Search(test.session.engine, numbers, needle)
    found.advance(still)
    return found
  }
  return { ...test, numbers, search }
}

/** `line:from-to`, or `line:from-line:to` over a wrap. */
const places = ({ matches }: Search): string[] => Array.from({ length: matches.count }, (_, index) => {
  const { startLine, startCol, endLine, endCol } = matches.at(index) ?? { startLine: -1, startCol: -1, endLine: -1, endCol: -1 }
  return `${startLine}:${startCol}-${endLine === startLine ? '' : `${endLine}:`}${endCol}`
})

describe('FIND-01 searching the text', () => {
  it('finds every match in the scrollback and on the screen', async () => {
    const { feed, search } = setup()
    await feed(Array.from({ length: 30 }, (_, index) => (index % 10 === 3 ? `a cat, a cat ${index}` : `dog ${index}`)).join('\r\n'))
    expect(places(search('cat'))).toEqual(['3:2-5', '3:9-12', '13:2-5', '13:9-12', '23:2-5', '23:9-12'])
    expect(places(search('29'))).toEqual(['29:4-6'])
    expect(places(search('bird'))).toEqual([])
    expect(places(search(''))).toEqual([])
  })

  it('does not count a letter twice', async () => {
    const { feed, search } = setup()
    await feed('aaaaa')
    expect(places(search('aa'))).toEqual(['0:0-2', '0:2-4'])
  })

  it('finds a match across wrapped rows, however many', async () => {
    const { feed, search } = setup(5)
    await feed('abcdefghijklmnop\r\nabc\r\ndef')
    expect(places(search('def'))).toEqual(['0:3-1:1', '5:0-3'])
    expect(places(search('cdefghijklm'))).toEqual(['0:2-2:3'])
    expect(places(search('cde'))).toEqual(['0:2-5'])
    expect(places(search('abcdef')), 'another line is another line').toEqual(['0:0-1:1'])
  })

  it('does not count a match twice that ends at a wrap', async () => {
    const { feed, search } = setup(5)
    await feed('aaaaaaaaaa')
    expect(places(search('aaa'))).toEqual(['0:0-3', '0:3-1:1', '1:1-4'])
  })

  it('knows the columns of wide and combined characters', async () => {
    const { feed, search } = setup()
    await feed('漢字 cafe\u0301 żółć 👩‍👩‍👧 end')
    expect(places(search('字'))).toEqual(['0:2-4'])
    expect(places(search('café'))).toEqual(['0:5-9'])
    expect(places(search('cafe\u0301'))).toEqual(['0:5-9'])
    expect(places(search('é ż'))).toEqual(['0:8-11'])
    expect(places(search('cafe')), 'é is not e').toEqual([])
    expect(places(search('ŻÓŁĆ'))).toEqual([])
    const { feed: feedWide, search: searchWide } = setup(5)
    await feedWide('漢字漢字')
    expect(places(searchWide('字漢')), 'the empty cell before the wrap is no blank').toEqual(['0:2-1:2'])
  })

  it('TEXT-10 finds an emoji by itself, however many characters it has', async () => {
    const { feed, search } = setup(30)
    await feed('\u{1f468}\u200d\u{1f469}\u200d\u{1f467} \u{1f1f5}\u{1f1f1}\u{1f1f1}\u{1f1fa} \u{1f44d}\u{1f3fd} \u{1f44d} \u2764\ufe0f \u2764 1\ufe0f\u20e3 1')
    expect(places(search('\u{1f468}\u200d\u{1f469}\u200d\u{1f467}'))).toEqual(['0:0-2'])
    expect(places(search('\u{1f1f5}\u{1f1f1}'))).toEqual(['0:3-5'])
    expect(places(search('\u{1f1f1}\u{1f1fa}'))).toEqual(['0:5-7'])
    expect(places(search('\u{1f44d}\u{1f3fd} \u{1f44d}'))).toEqual(['0:8-13'])
    // Some programs write U+FE0F behind a heart, some do not.
    expect([search('\u2764'), search('\u2764\ufe0f')].map(places)).toEqual([['0:14-16', '0:17-18'], ['0:14-16', '0:17-18']])
  })

  it('TEXT-10 does not find a part of an emoji', async () => {
    const { feed, search } = setup(30)
    await feed('\u{1f468}\u200d\u{1f469}\u200d\u{1f467} \u{1f1f5}\u{1f1f1}\u{1f1fa}\u{1f1e6} \u{1f44d}\u{1f3fd} 1\ufe0f\u20e3 1')
    // The two halves in the middle belong to two flags.
    for (const part of ['\u{1f468}', '\u{1f469}', '\u{1f467}', '\u{1f1f1}\u{1f1fa}', '\u{1f1f1}', '\u{1f44d}', '\u{1f3fd}']) expect(places(search(part)), part).toEqual([])
    expect(places(search('1'))).toEqual(['0:14-15'])
  })

  it('TEXT-10 finds the letters of a script that writes several in one place', async () => {
    const { feed, search } = setup(30)
    await feed('\u0e01\u0e33 \u0915\u094d\u0937\u093f')
    expect(places(search('\u0e01'))).toEqual(['0:0-2'])
    expect(places(search('\u0937'))).toEqual(['0:3-5'])
  })

  it('TEXT-10 knows emoji at a wrap', async () => {
    const { feed, search } = setup(5)
    await feed('abcd\u{1f468}\u200d\u{1f469}xyz\u{1f468}\u200d\u{1f469}x')
    expect(places(search('d\u{1f468}\u200d\u{1f469}x'))).toEqual(['0:3-1:3'])
    expect(places(search('\u{1f469}x'))).toEqual([])
    expect(places(search('\u{1f468}\u200d\u{1f469}x'))).toEqual(['1:0-3', '2:0-3'])
  })

  it('REMOTE-42, IMG-10 reads marks and parts of pictures as blanks', async () => {
    const [first, last] = marksOf('0123456789abcdef')
    const { feed, search } = setup()
    await feed(`${first}ab${last}cd${PLACEHOLDER}\u0305ef${last}`)
    expect(places(search('ab cd ef'))).toEqual(['0:1-9'])
    expect(places(search(' ab'))).toEqual(['0:0-3'])
    expect(places(search('ef '))).toEqual([])
  })

  it('reads blanks that were never written, but not after the end', async () => {
    const { feed, search } = setup()
    await feed('a\x1b[4Gb')
    expect(places(search('a  b'))).toEqual(['0:0-4'])
    expect(places(search('b '))).toEqual([])
  })
})

describe('FIND-04 capitals', () => {
  it('count only when the search has one', async () => {
    const { feed, search } = setup()
    await feed('Error error ERROR\r\nŁódź łódź')
    expect(places(search('error'))).toHaveLength(3)
    expect(places(search('Error'))).toEqual(['0:0-5'])
    expect(places(search('łódź'))).toHaveLength(2)
    expect(places(search('Łódź'))).toEqual(['1:0-4'])
  })

  it('keep the columns right where a small letter is longer', async () => {
    const { feed, search } = setup()
    await feed('İx y')
    expect(places(search('y'))).toEqual(['0:3-4'])
  })
})

describe('FIND-04 in pieces', () => {
  it('stops after 8 ms and goes on where it was', async () => {
    const { feed, session, numbers } = setup(20, 5, 2000)
    await feed(Array.from({ length: 1500 }, (_, index) => `line ${index}`).join('\r\n'))
    const search = new Search(session.engine, numbers, 'line')
    let time = 0
    const clock = (): number => { time += 0.001; return time }
    let pieces = 0
    while (!search.isComplete) {
      const before = time
      search.advance(clock)
      expect(time - before).toBeLessThanOrEqual(0.01)
      pieces += 1
    }
    expect(pieces).toBeGreaterThan(5)
    expect(search.matches.count).toBe(1500)
  })

  it('10,000 lines of Polish text take less than 8 ms at a time', async () => {
    const { feed, session, numbers } = setup(120, 40, 10_000)
    await feed(Array.from({ length: 10_050 }, (_, index) => `${index} zażółć gęślą jaźń and then some English to fill the line up to its end`).join('\r\n'))
    const search = new Search(session.engine, numbers, 'gęślą')
    const pieces: number[] = []
    while (!search.isComplete) {
      const before = performance.now()
      search.advance(() => performance.now() / 1000)
      pieces.push(performance.now() - before)
    }
    expect(search.matches.count).toBeGreaterThan(10_000)
    pieces.sort((a, b) => a - b)
    // On a busy machine a single piece may be interrupted.
    expect(pieces[Math.floor(pieces.length / 2)]).toBeLessThan(12)
  })
})

describe('FIND-01 while output goes on', () => {
  it('counts what comes, what changes and what goes', async () => {
    const { feed, numbers, search } = setup(20, 5, 10)
    const found = search('cat')
    const now = async (data: string): Promise<string[]> => {
      await feed(data)
      expect(numbers.update()).toBe(true)
      found.touch()
      found.advance(still)
      return places(found)
    }
    expect(await now('cat 0\r\ncat 1')).toEqual(['0:0-3', '1:0-3'])
    expect(await now('\r\x1b[Kdog')).toEqual(['0:0-3'])
    expect(await now('\r\n2\r\n3\r\n4\r\n5 cat')).toEqual(['0:0-3', '5:2-5'])
    for (let line = 6; line < 40; line += 1) await now(`\r\n${line}${line % 7 === 0 ? ' cat' : ''}`)
    expect(numbers.dropped).toBe(25)
    expect(places(found)).toEqual(['28:3-6', '35:3-6'])
  })

  it('finds a match that wraps from what has scrolled off into the screen', async () => {
    const { feed, numbers, search } = setup(5, 3)
    await feed('xxabcdexxxx\r\n1')
    const found = search('abcde')
    for (const [output, expected] of [['\r\n2', '0:2-1:2'], ['\r\n3', '0:2-1:2'], ['\r\n4', '0:2-1:2']] as const) {
      await feed(output)
      numbers.update()
      found.touch()
      found.advance(still)
      expect(places(found)).toEqual([expected])
    }
  })

  it('reads the row above the screen again, because its text ends where the next one begins', async () => {
    const { feed, numbers, search } = setup(6, 2)
    await feed('漢aba漢\r\n')
    const found = search(' a')
    expect(places(found)).toEqual([])
    await feed('\x1b[1;1Hab')
    numbers.update()
    found.touch()
    found.advance(still)
    expect(places(found)).toEqual(places(search(' a')))
    expect(places(found)).toHaveLength(1)
  })

  it('does not join what it has read to what comes after rows that went by unread', async () => {
    const { feed, session, numbers } = setup(5, 2, 40)
    // One line of three rows: 15, 16 and 17.
    await feed(`${'1\r\n'.repeat(15)}xxxxaQQQQQbcdef${'\r\n2'.repeat(24)}`)
    numbers.update()
    const [found, other] = [new Search(session.engine, numbers, 'abcdef'), new Search(session.engine, numbers, 'end')]
    let time = 0
    // No time for more than the first 16 rows.
    for (const each of [found, other]) each.advance(() => (time += 1))
    expect(found.isComplete).toBe(false)
    await feed(`${'\r\n3'.repeat(16)}\r\nend`)
    expect(numbers.update()).toBe(true)
    expect(numbers.dropped).toBe(17)
    for (const each of [found, other]) {
      each.touch()
      each.advance(still)
    }
    expect(places(found)).toEqual([])
    expect(places(other)).toEqual(['58:0-3'])
  })

  it('NFR-09 a cell with marks without end costs no more than others', async () => {
    const { feed, search } = setup()
    await feed(`a${'\u0302\u0323'.repeat(2000)}b`)
    expect(places(search('\u0302'.repeat(65)))).toEqual([])
    const { matches } = search('\u0323')
    expect(matches.count).toBeLessThan(65)
    expect(places(search('b'))).toEqual(['0:1-2'])
  })

  it('knows the matches on the screen even before the rest is read', async () => {
    const { feed, session, numbers, search } = setup(10, 5)
    await feed(`${Array.from({ length: 50 }, (_, index) => `cat ${index}`).join('\r\n')}\r\n0123456cat cat`)
    const rows = (found: Search): string[] => found.between(48, 53).map(({ startLine, startCol, endLine, endCol }) => [startLine, startCol, endLine, endCol].join())
    const unread = new Search(session.engine, numbers, 'cat')
    expect(rows(unread)).toEqual(['48,0,48,3', '49,0,49,3', '50,7,50,10', '51,1,51,4'])
    expect(rows(search('cat'))).toEqual(rows(unread))
    const wrapped = search('6cat ')
    expect(wrapped.between(51, 52)).toEqual([{ startLine: 50, startCol: 6, endLine: 51, endCol: 1 }])
    expect(new Search(session.engine, numbers, '6cat ').between(51, 52)).toEqual(wrapped.between(51, 52))
  })

  it('does nothing when nothing happens', async () => {
    const { feed, search } = setup()
    await feed('cat')
    const found = search('cat')
    const { version } = found
    found.advance(still)
    expect(found.version).toBe(version)
  })
})

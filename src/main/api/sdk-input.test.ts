import { encodeEnd, encodeHi, encodeSay } from '@shared/api'
import { describe, expect, it } from 'vitest'
import * as sdk from '../../../sdk/retro-term.mjs'

/** The part of the client that takes our answers out of what is typed. It is no part of the interface, so the types do not have it. */
interface AnswerReader {
  turn(on: boolean): void
  expectReport(): void
  read(bytes: Buffer): void
  end(): void
}
interface ReaderOptions {
  readonly typed: (bytes: Buffer) => void
  readonly said: (words: string) => void
  readonly reported: () => void
  readonly clock: Clock
}
const { AnswerReader } = sdk as unknown as { readonly AnswerReader: new (options: ReaderOptions) => AnswerReader }

/** Goes only when it is told to. */
class Clock {
  #time = 0
  #timers: { readonly at: number; readonly run: () => void }[] = []

  now(): number {
    return this.#time
  }

  after(milliseconds: number, run: () => void): () => void {
    const timer = { at: this.#time + milliseconds, run }
    this.#timers.push(timer)
    return () => { this.#timers = this.#timers.filter((one) => one !== timer) }
  }

  pass(milliseconds: number): void {
    const end = this.#time + milliseconds
    for (;;) {
      const [next] = this.#timers.filter(({ at }) => at <= end).sort((one, other) => one.at - other.at)
      if (next === undefined) break
      this.#time = next.at
      this.#timers = this.#timers.filter((one) => one !== next)
      next.run()
    }
    this.#time = end
  }
}

/** The same sequence of numbers for the same seed, 0..1 (mulberry32). */
function chance(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

function setUp({ reports = 0 } = {}) {
  const clock = new Clock()
  const typed: Buffer[] = []
  const said: string[] = []
  let reported = 0
  const reader = new AnswerReader({ clock, typed: (bytes) => { typed.push(bytes) }, said: (words) => { said.push(words) }, reported: () => { reported += 1 } })
  reader.turn(true)
  for (let count = 0; count < reports; count += 1) reader.expectReport()
  return {
    clock, reader, said,
    get reported() { return reported },
    get text() { return Buffer.concat(typed).toString() },
    get pieces() { return typed.map(String) },
    get bytes() { return Buffer.concat(typed) },
  }
}

const SECRET = '0123456789abcdef0123456789abcdef'
const TAG = '89abcdef'
const SAID = [
  encodeHi(TAG, SECRET), encodeEnd(TAG, 'refused'), encodeEnd(TAG, 'gone'), encodeEnd(TAG, 'off'),
  encodeSay(TAG, '0a1b2c3d', '{"jsonrpc":"2.0","method":"key","params":{"key":2,"action":"press"}}'), encodeSay(TAG, '0a1b2c3d', '{"jsonrpc":"2.0","id":7,"result":null}'), encodeSay(TAG, '0a1b2c3d', '{"a":"ążź 🙂???>>>"}'),
]
/** What terminals say when they are asked who they are. */
const REPORTS = ['\x1b[?1;2c', '\x1b[?62;4;22c', '\x1b[?6c']

const KEYS = [
  'a', 'Z', '7', ' ', '\r', '\t', '\x7f', '\x03', '\x04', ';', ']', '[', '\\', '1979', ']1979;', 'ą', 'ę', 'łóżko', '🙂', '👩‍🚀',
  // Esc alone, and with Option as Alt.
  '\x1b', '\x1ba', '\x1b]', '\x1b[', '\x1b\\', '\x1b\x1b',
  // Arrows, function keys, with modifiers, and in the encoding of kitty.
  '\x1b[A', '\x1bOB', '\x1b[1;5C', '\x1b[1;2D', '\x1b[H', '\x1b[3~', '\x1bOP', '\x1b[15~', '\x1b[Z', '\x1b[97;5u', '\x1b[27u', '\x1b[57441;2:3u', '\x1b[?1u', '\x1b[?2026;2$y',
  // Focus, mouse, paste.
  '\x1b[I', '\x1b[O', '\x1b[<0;12;30M', '\x1b[<35;100;7m', '\x1b[200~ls -l\rrm 1979;\x1b[201~', '\x1b[200~zażółć 🙂\x1b[201~',
  // Answers to questions of the program itself.
  '\x1b]11;rgb:1111/2222/3333\x1b\\', '\x1b]10;rgb:ffff/b000/0000\x07', '\x1b[24;80R', '\x1bP1$r0m\x1b\\', '\x1b]19;x\x1b\\', '\x1b]1337;y\x07',
].map((keys) => Buffer.from(keys))
/** X10 mouse reports hold plain bytes, up to 255. */
const oldMouse = (random: () => number): Buffer => Buffer.from([0x1b, 0x5b, 0x4d, 32 + Math.floor(random() * 4), 33 + Math.floor(random() * 223), 33 + Math.floor(random() * 223)])

interface Mixture {
  readonly all: Buffer
  readonly typed: Buffer
  readonly said: readonly string[]
  readonly reports: number
}

/** Keys and answers one behind the other, as they lie in the terminal. */
function mix(random: () => number): Mixture {
  const pick = <T>(list: readonly T[]): T => {
    const [first] = list
    return list[Math.floor(random() * list.length)] ?? (first as T)
  }
  const [all, typed, said]: [Buffer[], Buffer[], string[]] = [[], [], []]
  let reports = 0
  const count = 4 + Math.floor(random() * 8)
  for (let index = 0; index < count; index += 1) {
    const kind = random()
    if (kind < 0.35) {
      const answer = pick(SAID)
      all.push(Buffer.from(answer))
      said.push(answer.slice('\x1b]1979;'.length, -2))
    } else if (kind < 0.43) {
      all.push(Buffer.from(pick(REPORTS)))
      reports += 1
    } else {
      const keys = kind < 0.5 ? oldMouse(random) : pick(KEYS)
      all.push(keys)
      typed.push(keys)
    }
  }
  return { all: Buffer.concat(all), typed: Buffer.concat(typed), said, reports }
}

const MIXTURES = 400
const LEAST_CUTS = 50_000

describe('REMOTE-51 what is typed comes out as it went in, without ours', () => {
  const run = ({ reports }: Mixture, pieces: readonly Buffer[]): readonly [string, readonly string[], number] => {
    const test = setUp({ reports })
    for (const piece of pieces) test.reader.read(piece)
    // Whatever is still held comes out by itself.
    test.clock.pass(1_000)
    return [test.bytes.toString('hex'), test.said, test.reported]
  }

  it(`in ${MIXTURES} mixtures of keys, pastes, mouse and answers, each cut at every place`, () => {
    let cuts = 0
    for (let seed = 1; seed <= MIXTURES; seed += 1) {
      const mixture = mix(chance(seed))
      const { all } = mixture
      const wanted = [mixture.typed.toString('hex'), mixture.said, mixture.reports]
      // Compared by hand, since expect() would take longer than all the rest.
      const check = (pieces: readonly Buffer[], how: string): void => {
        const found = run(mixture, pieces)
        if (JSON.stringify(found) !== JSON.stringify(wanted)) expect(found, `mixture ${seed}, ${how}: ${JSON.stringify(all.toString('latin1'))}`).toEqual(wanted)
      }
      for (let cut = 0; cut <= all.length; cut += 1) {
        check([all.subarray(0, cut), all.subarray(cut)], `cut at ${cut}`)
        cuts += 1
      }
      check(Array.from(all, (byte) => Buffer.from([byte])), 'byte by byte')
      const random = chance(1_000 + seed)
      for (let round = 0; round < 5; round += 1) {
        const pieces: Buffer[] = []
        for (let at = 0; at < all.length;) {
          const end = at + 1 + Math.floor(random() * 20)
          pieces.push(all.subarray(at, end))
          at = end
        }
        check(pieces, `random pieces ${round}`)
      }
    }
    expect(cuts, 'places that were cut').toBeGreaterThan(LEAST_CUTS)
  }, 60_000)

  it('keeps the keys on both sides of an answer apart, or Esc and a letter would be Alt', () => {
    const test = setUp()
    test.reader.read(Buffer.from(`\x1b${encodeEnd(TAG, 'off')}x`))
    expect(test.pieces).toEqual(['\x1b', 'x'])
  })

  it('hands on what it has nothing to do with, piece by piece and at once', () => {
    const test = setUp()
    const pieces = ['w', '\x1b[A', 'zażółć', '\x1b[<0;1;1M', '\x1ba']
    for (const piece of pieces) test.reader.read(Buffer.from(piece))
    expect(test.pieces).toEqual(pieces)
  })

  it('holds a single Esc back for no more than 50 ms, and Option with ] neither', () => {
    for (const key of ['\x1b', '\x1b]']) {
      const test = setUp()
      test.reader.read(Buffer.from(key))
      test.clock.pass(49)
      expect(test.text).toBe('')
      test.clock.pass(1)
      expect(test.text).toBe(key)
      test.clock.pass(5_000)
      expect(test.text).toBe(key)
    }
  })

  it('does not make a letter wait that is typed soon after Esc', () => {
    const test = setUp()
    test.reader.read(Buffer.from('\x1b'))
    test.clock.pass(20)
    test.reader.read(Buffer.from('q'))
    expect(test.text).toBe('\x1bq')
    test.reader.read(Buffer.from('\x1b'))
    test.clock.pass(2_000)
    test.reader.read(Buffer.from(']'))
    test.clock.pass(50)
    expect(test.text).toBe('\x1bq\x1b]')
  })

  it.each([4, 30, 200])('takes an answer out that is cut behind its first ESC with a gap of %i ms', (gap) => {
    const answer = encodeSay(TAG, '0a1b2c3d', '{"id":1}')
    const test = setUp()
    test.reader.read(Buffer.from(`a${answer.slice(0, 1)}`))
    test.clock.pass(gap)
    test.reader.read(Buffer.from(`${answer.slice(1)}b`))
    // After 50 ms the Esc was somebody's key, as far as anybody can know. The rest is ours all the same.
    expect(test.text).toBe(gap < 50 ? 'ab' : 'a\x1bb')
    expect(test.said).toEqual([answer.slice(7, -2)])
  })

  it('waits for the rest of an answer on a slow line, and lets go of what never becomes one', () => {
    const answer = encodeSay(TAG, '0a1b2c3d', '{"id":1}')
    for (const cut of [3, 5, 7, 12, answer.length - 1]) {
      const test = setUp()
      test.reader.read(Buffer.from(answer.slice(0, cut)))
      test.clock.pass(900)
      test.reader.read(Buffer.from(answer.slice(cut)))
      expect([test.text, test.said.length], `cut at ${cut}`).toEqual(['', 1])
    }
    const test = setUp()
    test.reader.read(Buffer.from('\x1b]197'))
    test.clock.pass(1_000)
    expect(test.text).toBe('\x1b]197')
    test.reader.read(Buffer.from('x'))
    expect(test.text).toBe('\x1b]197x')
  })

  it('loses no key behind an answer that was cut off', () => {
    const test = setUp()
    test.reader.read(Buffer.from('\x1b]1979;say:abc'))
    test.reader.read(Buffer.from('w'))
    test.reader.read(Buffer.from('\x1b[A'))
    expect(test.text).toBe('\x1b]1979;say:abcw\x1b[A')
    expect(test.said).toEqual([])
  })

  it('takes out the answer behind one that was cut off', () => {
    const test = setUp()
    test.reader.read(Buffer.from(`\x1b]1979;say:abc${encodeEnd(TAG, 'gone')}`))
    expect([test.text, test.said]).toEqual(['\x1b]1979;say:abc', [`end:${TAG}:gone`]])
  })

  it('does not collect without end what looks like an answer', () => {
    const test = setUp()
    const piece = Buffer.alloc(64 * 1024, 'A')
    test.reader.read(Buffer.from('\x1b]1979;say:'))
    for (let count = 0; count < 20; count += 1) test.reader.read(piece)
    expect(test.bytes.length).toBe(11 + 20 * piece.length)
    test.reader.read(Buffer.from('q'))
    expect(test.text.endsWith('Aq')).toBe(true)
  })

  it('takes out as many reports about the terminal as were asked for, and leaves the others to the program', () => {
    const test = setUp({ reports: 1 })
    test.reader.read(Buffer.from('\x1b[?62;4ca\x1b[?62;4cb'))
    expect([test.text, test.reported]).toEqual(['a\x1b[?62;4cb', 1])
  })

  it('holds nothing back once it is off', () => {
    const test = setUp()
    test.reader.read(Buffer.from('\x1b'))
    test.reader.turn(false)
    expect(test.text).toBe('\x1b')
    test.reader.read(Buffer.from('\x1b'))
    expect(test.text).toBe('\x1b\x1b')
    test.reader.read(Buffer.from(encodeEnd(TAG, 'off')))
    expect(test.said).toEqual([])
  })

  it('gives out what it holds when the keyboard ends', () => {
    const test = setUp()
    test.reader.read(Buffer.from('q\x1b]1979;say:'))
    test.reader.end()
    expect(test.text).toBe('q\x1b]1979;say:')
  })
})

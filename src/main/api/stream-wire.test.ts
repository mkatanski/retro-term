import { API_ERRORS, encodeSay } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { encodeError, encodeEvent, encodeResult } from './json-rpc'
import { MOST_AHEAD, StreamWire } from './stream-wire'

const TAG = '01234567'
const RECEIPT = '0a1b2c3d'
const say = (line: string): string => encodeSay(TAG, RECEIPT, line)

/** A wire with a clock of the test, and what it has written. */
function setUp() {
  const written: string[] = []
  const state = { time: 0, waiting: 0, timer: null as (() => void) | null }
  const ends: string[] = []
  const wire = new StreamWire({ tag: TAG, receipt: () => RECEIPT, write: (text) => written.push(text), waiting: () => state.waiting, now: () => state.time, after: (_, run) => { state.timer = run }, onHangUp: (how) => ends.push(how) })
  return { wire, written, state, ends }
}
const press = encodeEvent({ name: 'key', key: 1, action: 'press' })
const release = encodeEvent({ name: 'key', key: 1, action: 'release' })
const resize = (cols: number): string => encodeEvent({ name: 'resize', cols, rows: 24 })

describe('REMOTE-30 a wire that goes through a terminal', () => {
  it('says each line at once while the program is heard', () => {
    const { wire, written, state } = setUp()
    state.time = 2.9
    wire.send(press)
    expect(written).toEqual([say(press)])
  })

  it('says nothing from the third second of silence on, to a tenth of a second', () => {
    const { wire, written, state } = setUp()
    wire.heard()
    state.time = 2.95
    wire.send(resize(80))
    state.time = 3
    wire.send(resize(81))
    state.time = 5.9
    wire.send(press)
    expect(written).toEqual([say(resize(80))])
    expect(wire.silence).toBeCloseTo(5.9)
  })

  it('tells what has changed once the program is heard again, but no press of a key', () => {
    const { wire, written, state } = setUp()
    state.time = 4
    const answer = encodeResult(7, null)
    for (const line of [resize(90), press, encodeEvent({ name: 'shown', shown: false }), release, answer, resize(100)]) wire.send(line)
    expect(written).toEqual([])
    wire.heard()
    expect(written).toEqual([[encodeEvent({ name: 'shown', shown: false }), answer, resize(100)].map(say).join('')])
    wire.heard()
    expect(written).toHaveLength(1)
  })

  it('tells that a key has come up when it had told that it went down', () => {
    const { wire, written, state } = setUp()
    wire.send(press)
    state.time = 3.5
    wire.send(release)
    wire.heard()
    expect(written).toEqual([press, release].map(say))
  })
})

describe('REMOTE-05 a program that reads slowly', () => {
  it('has only a little ahead of the keys of the player, and gets the rest in order as it reads', () => {
    const { wire, written, state } = setUp()
    state.waiting = 1
    const answers = Array.from({ length: 2_000 }, (_, id) => encodeError(id, 'tooFast', 'x'.repeat(100)))
    wire.answer(answers.slice(0, 1_000))
    for (const line of answers.slice(1_000)) wire.send(line)
    expect(written.join('').length).toBeLessThan(MOST_AHEAD + 1_000)
    let rounds = 0
    while (state.timer !== null) {
      const { timer } = state
      state.timer = null
      // It has taken all of it every other time.
      state.waiting = rounds % 2
      const before = written.join('').length
      timer()
      expect(written.join('').length - before).toBeLessThan(MOST_AHEAD + 1_000)
      rounds += 1
    }
    expect(written.join('')).toBe(answers.map(say).join(''))
    state.waiting = 0
    expect(wire.unread).toBe(0)
  })

  it('and of events only the newest', () => {
    const { wire, written, state } = setUp()
    state.waiting = 1
    wire.answer(Array.from({ length: 1_000 }, (_, id) => encodeError(id, 'tooFast', 'x'.repeat(100))))
    for (let cols = 50; cols < 100; cols += 1) wire.send(resize(cols))
    state.waiting = 0
    while (state.timer !== null) {
      const { timer } = state
      state.timer = null
      timer()
    }
    expect(written.join('').split(say(resize(99)))).toHaveLength(2)
    expect(written.join('')).not.toContain(say(resize(98)))
  })
})

describe('REMOTE-05 a program that reads nothing', () => {
  it('has as much unread as was written since its terminal took everything', () => {
    const { wire, state } = setUp()
    const line = encodeError(1, 'tooFast', 'x'.repeat(100))
    wire.send(line)
    expect(wire.unread).toBe(0)
    state.waiting = 1
    wire.send(line)
    wire.send(line)
    expect(wire.unread).toBeGreaterThan(2 * 100)
    state.waiting = 0
    expect(wire.unread).toBe(0)
    expect(line).toContain(String(API_ERRORS.tooFast))
  })

  it('counts what is kept in silence, too', () => {
    const { wire, state } = setUp()
    state.time = 4
    for (let id = 0; id < 10; id += 1) wire.send(encodeResult(id, null))
    expect(wire.unread).toBeGreaterThan(300)
  })

  it('knows whether somebody listens, and who has hung up', () => {
    const { wire, ends } = setUp()
    expect(wire.isListening).toBe(true)
    wire.listen(false)
    expect(wire.isListening).toBe(false)
    wire.finish()
    wire.cut()
    expect(ends).toEqual(['finish', 'cut'])
  })
})

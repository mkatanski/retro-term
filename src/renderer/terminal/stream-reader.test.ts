import { API_LIMITS, STREAM_HEAD } from '@shared/api'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { STREAM_LIMIT, type StreamListener } from './stream-reader'
import { createTestSession, rowText } from './testing'

const ST = '\x1b\\'
const SECRET = '0123456789abcdef0123456789abcdef'

function setUp(hold: (data: string) => void | Promise<void> = () => undefined) {
  const terminal = createTestSession(40, 5)
  const log: unknown[] = []
  const listener: StreamListener = {
    said: (data, length) => {
      log.push(data.length === length ? data : [data.length, length])
      return hold(data)
    },
    ended: () => { log.push('ended') },
    reset: () => { log.push('reset') },
  }
  terminal.session.followStream(listener)
  return { ...terminal, log }
}

describe('REMOTE-01 sequences for the monitor in the text of a channel', () => {
  it('are taken out and handed on, wherever they are cut', async () => {
    const text = `one\x1b]1979;hello;1${ST}two\x1b]1979;call;${SECRET};{"id":1}\x07three`
    for (let cut = 0; cut <= text.length; cut += 1) {
      const { feed, session, log } = setUp()
      await feed(text.slice(0, cut))
      await feed(text.slice(cut))
      session.sync()
      expect(rowText(session, 0)).toBe('onetwothree')
      expect(log).toEqual(['hello;1', `call;${SECRET};{"id":1}`])
    }
  })

  it('REMOTE-31 marks of a shell and a reset are told, too, and still do what they did', async () => {
    const { feed, session, log } = setUp()
    let finished = 0
    session.onCommandFinished(() => { finished += 1 })
    await feed('\x1b]133;C\x07text\x1b]133;D;1\x07\x1b]133;A\x07\x1b]133;B\x07')
    expect([log, finished]).toEqual([['ended', 'ended'], 1])
    await feed('\x1bc')
    session.sync()
    expect([log.at(-1), rowText(session, 0)]).toEqual(['reset', ''])
  })
})

describe('REMOTE-06 calls and text stay in order', () => {
  it('nothing behind a sequence is parsed before the listener is through with it', async () => {
    let goOn: () => void = () => undefined
    const { session, feed, log } = setUp((data) => (data === 'scene' ? new Promise((resolve) => { goOn = resolve }) : undefined))
    const fed = feed(`first\r\n\x1b]1979;scene${ST}second\r\n\x1b]1979;next${ST}`)
    await expect.poll(() => log).toEqual(['scene'])
    session.sync()
    expect([rowText(session, 0), rowText(session, 1)]).toEqual(['first', ''])
    session.resize(50, 6)
    goOn()
    await fed
    session.sync()
    expect([rowText(session, 0), rowText(session, 1), log]).toEqual(['first', 'second', ['scene', 'next']])
  })

  it('a channel that is closed meanwhile takes no harm', async () => {
    let goOn: () => void = () => undefined
    const { session, log } = setUp((data) => (data === 'scene' ? new Promise((resolve) => { goOn = resolve }) : undefined))
    session.write(`\x1b]1979;scene${ST}second\x1b]1979;next${ST}`)
    await expect.poll(() => log).toEqual(['scene'])
    session.dispose()
    goOn()
    await new Promise((resolve) => { setTimeout(resolve, 20) })
  })
})

describe('REMOTE-05 the frame is bounded', () => {
  it('a line of the longest length comes whole, and of a longer one only its beginning', async () => {
    const { feed, log } = setUp()
    const longest = `call;${SECRET};${'x'.repeat(STREAM_LIMIT - 38)}`
    await feed(`\x1b]1979;${longest}${ST}`)
    expect(log.splice(0)).toEqual([longest])
    await feed(`\x1b]1979;${longest}x${ST}text`)
    expect(log).toEqual([[STREAM_HEAD, STREAM_LIMIT + 1]])
    expect(STREAM_LIMIT).toBe(API_LIMITS.lineBytes + STREAM_HEAD)
  })

  it('50 MB without an end take no more memory than that, and the text behind them comes through', async () => {
    setFlagsFromString('--expose-gc')
    const collect = runInNewContext('gc') as () => void
    const { session, feed, log } = setUp()
    const heap = (): number => {
      collect()
      return process.memoryUsage().heapUsed
    }
    const piece = 'x'.repeat(64 * 1024)
    // What the way through the parser takes in any case: the same once with a number that nobody knows, and is not kept.
    await feed(`\x1b]1978;call;${SECRET};`)
    for (let sent = 0; sent < 10 * 1024 * 1024; sent += piece.length) await feed(piece)
    await feed(ST)
    await feed(`\x1b]1979;call;${SECRET};`)
    const before = heap()
    const held: number[] = []
    for (let sent = 0; sent < 50 * 1024 * 1024; sent += piece.length) {
      await feed(piece)
      if (sent < 2 * API_LIMITS.lineBytes || sent % (10 * 1024 * 1024) === 0) held.push(heap() - before)
    }
    held.push(heap() - before)
    console.warn(`REMOTE-05: 50 MB in one sequence hold at most ${Math.round(Math.max(...held) / 1024)} kB, and ${Math.round((held.at(-1) ?? 0) / 1024)} kB at the end`)
    // The heap of the test itself moves by some kB.
    expect(Math.max(...held)).toBeLessThan(STREAM_LIMIT + 32 * 1024)
    expect(held.at(-1)).toBeLessThan(STREAM_LIMIT / 2)
    await feed(`${ST}behind`)
    session.sync()
    expect([rowText(session, 0), log]).toEqual(['behind', [[STREAM_HEAD, 50 * 1024 * 1024 + 38]]])
  }, 60_000)

  it('one that is given up in the middle is not handed on', async () => {
    const { session, feed, log } = setUp()
    await feed(`\x1b]1979;hello;1\x18text`)
    session.sync()
    expect([log, rowText(session, 0)]).toEqual([[], 'text'])
  })
})

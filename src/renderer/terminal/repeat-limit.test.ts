import { describe, expect, it } from 'vitest'
import { LONGEST_CLUSTER } from './cluster-limit'
import { createTestSession, screenText } from './testing'

const ABSURD = 2_147_483_647

describe('NFR-09 repeat counts', () => {
  it.each(['S', 'T', 'L', 'M', 'I', 'Z', 'b'])('CSI %s does not keep the terminal busy', async (final) => {
    const { session, frame } = createTestSession(20, 5)
    const started = performance.now()
    await frame(`x\x1b[${ABSURD}${final}`)
    await frame('\x1b[2J\x1b[Hstill here')
    expect(performance.now() - started).toBeLessThan(500)
    expect(screenText(session)[0]).toBe('still here')
  })

  it.each(['S', 'T', 'L', 'M', 'I', 'Z', 'b'])('a chunk full of CSI 9999 %s does not, either', async (final) => {
    const { session, frame } = createTestSession(80, 24, 10_000)
    await frame('\r\n'.repeat(5000))
    const started = performance.now()
    await frame(`x\x1b[9999${final}`.repeat(1000))
    expect(performance.now() - started).toBeLessThan(500)
    await frame('\x1b[2J\x1b[Hstill here')
    expect(screenText(session)[0]).toBe('still here')
  })

  it.each([4800, 9999, ABSURD])('a letter under a pile of marks is not repeated %s times over', async (count) => {
    const { session, frame } = createTestSession(120, 40)
    await frame(`x${'\u0301'.repeat(1500)}\x1b[${count}b`)
    const letters = session.grid.chars.filter((char) => char.startsWith('x'))
    expect(letters).toHaveLength(1 + Math.floor((120 * 40) / LONGEST_CLUSTER))
    await frame('\x1b[2J\x1b[Hstill here')
    expect(screenText(session)[0]).toBe('still here')
  })

  it('a letter with more marks than the screen has cells is not repeated at all', async () => {
    const { session, frame } = createTestSession(10, 5)
    await frame(`x${'\u0301'.repeat(200)}\x1b[b\x1b[5by`)
    expect(session.grid.chars.filter((char) => char.startsWith('x'))).toHaveLength(1)
    expect(session.grid.chars[1]).toBe('y')
  })

  it('a wide character under a pile of marks is held back in the same way', async () => {
    const { session, frame } = createTestSession(10, 5)
    await frame(`\u6f22${'\u0301'.repeat(200)}\x1b[9999b`)
    expect(session.grid.chars.filter((char) => char.startsWith('\u6f22'))).toHaveLength(1)
  })

  it('an accented and a wide letter still repeat along a row', async () => {
    const { session, frame } = createTestSession(10, 4)
    await frame('e\u0301\x1b[9b\r\n\u6f22\x1b[4b')
    expect(session.grid.chars.slice(0, 10)).toEqual(Array.from({ length: 10 }, () => 'e\u0301'))
    expect(session.grid.chars.slice(10, 20).filter((char) => char === '\u6f22')).toHaveLength(5)
  })

  it('the rest of the app has its turn while a chunk full of work is parsed', async () => {
    const { feed } = createTestSession(120, 40)
    let turns = 0
    const timer = setInterval(() => { turns += 1 }, 0)
    await feed('x\x1b[9999b'.repeat(4000))
    clearInterval(timer)
    expect(turns).toBeGreaterThan(5)
  })

  it('a count beyond the screen does what the whole screen would', async () => {
    const { session, frame } = createTestSession(10, 3)
    await frame('one\r\ntwo\r\nthree\x1b[2;1H\x1b[99M')
    expect(screenText(session)).toEqual(['one', '', ''])
    await frame('a\x1b[99Ib')
    expect(screenText(session)).toEqual(['one', 'a        b', ''])
    await frame(`\x1b[H#\x1b[${ABSURD}b`)
    expect(screenText(session)).toEqual(['#'.repeat(10), '#'.repeat(10), '#'])
  })

  it('counts that programs use keep working', async () => {
    const { session, frame } = createTestSession(20, 4)
    await frame('ab\x1b[3b\r\ntwo\r\nthree\x1b[1S')
    expect(screenText(session)).toEqual(['two', 'three', '', ''])
    await frame('\x1b[999S')
    expect(screenText(session)).toEqual(['', '', '', ''])
  })
})

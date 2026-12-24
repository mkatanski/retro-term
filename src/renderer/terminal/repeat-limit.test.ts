import { describe, expect, it } from 'vitest'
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

  it('counts that programs use keep working', async () => {
    const { session, frame } = createTestSession(20, 4)
    await frame('ab\x1b[3b\r\ntwo\r\nthree\x1b[1S')
    expect(screenText(session)).toEqual(['two', 'three', '', ''])
    await frame('\x1b[999S')
    expect(screenText(session)).toEqual(['', '', '', ''])
  })
})

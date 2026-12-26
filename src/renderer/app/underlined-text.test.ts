import { describe, expect, it } from 'vitest'
import { createTestSession } from '../terminal/testing'
import { underlinedText } from './underlined-text'

describe('TEXT-11 what e2e runs see of the lines', () => {
  it('is one entry for each stretch with the same line', async () => {
    const { session, frame } = createTestSession(12, 3)
    await frame('a\x1b[4:3;58:2::1:2:3mb c漢\x1b[59md\x1b[mef\x1b[4mg\r\nh\x1b[mi')
    expect(underlinedText(session.grid)).toEqual([
      { row: 0, col: 1, text: 'b c漢', style: 'curly', color: 0x010203 },
      { row: 0, col: 6, text: 'd', style: 'curly', color: null },
      { row: 0, col: 9, text: 'g', style: 'straight', color: null },
      { row: 1, col: 0, text: 'h', style: 'straight', color: null },
    ])
  })
})

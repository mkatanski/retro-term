import { describe, expect, it } from 'vitest'
import { QueryTerminators } from './query-terminators'

const BEL = '\x07'
const ST = '\x1b\\'

/** Feeds the chunks and returns how the first `count` colour queries ended. */
function endings(chunks: readonly string[], count: number): string[] {
  const terminators = new QueryTerminators()
  for (const chunk of chunks) terminators.watch(chunk)
  return Array.from({ length: count }, () => terminators.next())
}

describe('QueryTerminators', () => {
  it('TERM-08 remembers how each colour query ended, in order', () => {
    expect(endings([`text\x1b]10;?${BEL}more\x1b]11;?${ST}\x1b]11;?${BEL}`], 3)).toEqual([BEL, ST, BEL])
  })

  it('TERM-08 a query may be cut at any point', () => {
    const query = `a\x1b]11;?${BEL}b`
    for (let cut = 0; cut <= query.length; cut += 1) {
      expect(endings([query.slice(0, cut), query.slice(cut)], 2), `cut at ${cut}`).toEqual([BEL, ST])
    }
    expect(endings([...query], 1)).toEqual([BEL])
  })

  it('ignores other sequences and cancelled ones', () => {
    expect(endings([`\x1b]133;A${BEL}\x1b]0;10;?${BEL}\x1b]10;?\x18${BEL}\x1b]104${BEL}`], 1)).toEqual([ST])
  })

  it('does not collect an endless sequence', () => {
    const chunks = Array.from({ length: 50 }, () => 'x'.repeat(1000))
    expect(endings(['\x1b]10;', ...chunks, BEL], 1)).toEqual([ST])
  })
})

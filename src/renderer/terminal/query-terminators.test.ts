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

  it('COLOR-07 knows the questions for the palette, too, however long and however often cut', () => {
    const all = `\x1b]4;${Array.from({ length: 256 }, (_, index) => `${index};?`).join(';')}${BEL}`
    expect(endings([`${all}\x1b]4;1;?${ST}\x1b]10;?${BEL}`], 3)).toEqual([BEL, ST, BEL])
    const chunks = `${all}\x1b]4;1;?${ST}${all}`.match(/[^]{1,97}/g) ?? []
    expect(endings(chunks, 4)).toEqual([BEL, ST, BEL, ST])
  })

  it('counts those without a question, for the parser meets them as well', () => {
    expect(endings([`\x1b]4;1;#ffffff${BEL}\x1b]4${BEL}\x1b]10${ST}\x1b]11;?${BEL}`], 4)).toEqual([BEL, BEL, ST, BEL])
  })

  it('sees one that begins where another ends', () => {
    expect(endings([`\x1b]10;?\x1b]11;?${BEL}`], 2)).toEqual([ST, BEL])
  })

  it('ignores other sequences and cancelled ones', () => {
    const others = ['133;A', '0;10;?', '104', '42;?', '110', '49;x', '1337;4;?'].map((other) => `\x1b]${other}${BEL}`).join('')
    expect(endings([`${others}\x1b]10;?\x18${BEL}\x1b]4;1;?\x1a${others}\x1b]4;1;?${ST}\x1b]4;1;?${BEL}`], 2)).toEqual([ST, BEL])
  })

  it('NFR-09 keeps nothing of an endless sequence, and knows the next one', () => {
    const chunks = Array.from({ length: 50 }, () => 'x'.repeat(1000))
    expect(endings(['\x1b]10;', ...chunks, `${ST}\x1b]10;?${BEL}`], 2)).toEqual([ST, BEL])
  })

  it('NFR-09 answers a flood in time that grows with it', () => {
    const terminators = new QueryTerminators()
    terminators.watch(`\x1b]10;?${BEL}\x1b]10;?${ST}`.repeat(150_000))
    const ends = Array.from({ length: 300_001 }, () => terminators.next())
    expect(ends.slice(0, 3)).toEqual([BEL, ST, BEL])
    expect(ends.slice(-3)).toEqual([BEL, ST, ST])
    expect(ends.filter((end) => end === BEL)).toHaveLength(150_000)
  })

  it('starts anew when the parser has seen everything, whatever became of one before', () => {
    const terminators = new QueryTerminators()
    // The parser drops a sequence that is too long, and nobody asks how it has ended.
    terminators.watch(`\x1b]4;1;?${BEL}`)
    terminators.watch('text')
    terminators.parsed()
    terminators.watch(`\x1b]10;?${ST}\x1b]4;`)
    terminators.parsed()
    expect(terminators.next()).toBe(BEL)
    terminators.parsed()
    terminators.watch(`2;?${BEL}`)
    expect(terminators.next()).toBe(BEL)
    expect(terminators.next()).toBe(ST)
  })
})

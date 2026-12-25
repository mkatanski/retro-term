import { describe, expect, it } from 'vitest'
import { LineReader, type Line } from './line-reader'

const drain = (reader: LineReader): Line[] => {
  const lines: Line[] = []
  for (let line = reader.next(); line !== null; line = reader.next()) lines.push(line)
  return lines
}
const texts = (lines: readonly Line[]): string[] => lines.map((line) => (line.kind === 'text' ? line.text : line.kind))

describe('API-01 a message per line', () => {
  it('finds the lines, however they arrive', () => {
    const bytes = Buffer.from('{"a":1}\nzażółć 📟\n\nlast')
    for (const size of [1, 2, 3, 7, bytes.length]) {
      const reader = new LineReader(100)
      const lines: Line[] = []
      for (let at = 0; at < bytes.length; at += size) {
        reader.push(Buffer.from(bytes.subarray(at, at + size)))
        lines.push(...drain(reader))
      }
      expect(texts(lines)).toEqual(['{"a":1}', 'zażółć 📟', ''])
      expect(reader.last()).toMatchObject({ kind: 'text', text: 'last' })
      expect(reader.last()).toBeNull()
    }
  })

  it('says how many bytes a line took, which is what it costs', () => {
    const reader = new LineReader(100)
    reader.push(Buffer.from('ąę\n'))
    expect(reader.next()).toEqual({ kind: 'text', text: 'ąę', bytes: 5 })
  })

  it('reports bytes that are no text and goes on', () => {
    const reader = new LineReader(100)
    reader.push(Buffer.from([0x22, 0xff, 0x22, 0x0a, 0x37, 0x0a]))
    expect(texts(drain(reader))).toEqual(['broken', '7'])
  })
})

describe('API-08 a line has an end', () => {
  it('takes one of exactly the limit and none that is longer', () => {
    const reader = new LineReader(10)
    reader.push(Buffer.from(`${'x'.repeat(10)}\n${'y'.repeat(11)}\nz\n`))
    expect(texts(drain(reader))).toEqual(['x'.repeat(10), 'long', 'z'])
  })

  it('does not wait for the end of a line that is too long, reports it once and keeps nothing of it', () => {
    const reader = new LineReader(10)
    const seen: Line[] = []
    for (let count = 0; count < 5; count += 1) {
      reader.push(Buffer.from('x'.repeat(8)))
      seen.push(...drain(reader))
    }
    reader.push(Buffer.from('xx\nnext\n'))
    seen.push(...drain(reader))
    expect(texts(seen)).toEqual(['long', 'rest', 'rest', 'rest', 'rest', 'next'])
    expect(seen.reduce((sum, line) => sum + line.bytes, 0)).toBe(48)
  })

  it('has nothing left after the end of such a line without a newline', () => {
    const reader = new LineReader(10)
    reader.push(Buffer.from('x'.repeat(20)))
    expect(texts(drain(reader))).toEqual(['long'])
    expect(reader.last()).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { encodePtyInput } from './pty-input'

/** What node-pty would write to the PTY. */
const bytes = (data: string): number[] => [...Buffer.from(encodePtyInput(data))]

describe('encodePtyInput', () => {
  it('leaves text alone, which node-pty writes as UTF-8', () => {
    for (const text of ['ls\r', 'zażółć', '\x1b[A', '\x1b[<0;200;3M', '\x1b[M']) expect(encodePtyInput(text)).toBe(text)
  })

  it('INPUT-09 writes a legacy mouse report with one byte per coordinate up to column 223', () => {
    expect(bytes(`\x1b[M ${String.fromCharCode(223 + 32, 120 + 32)}`)).toEqual([0x1b, 0x5b, 0x4d, 32, 255, 152])
  })

  it('INPUT-08 does the same for several wheel reports in a row', () => {
    const report = `\x1b[M\`${String.fromCharCode(200, 201)}`
    expect(bytes(report.repeat(2))).toEqual([0x1b, 0x5b, 0x4d, 0x60, 200, 201, 0x1b, 0x5b, 0x4d, 0x60, 200, 201])
  })

  it('does not take text that only begins like a report for one', () => {
    const text = '\x1b[Mabcą'
    expect(encodePtyInput(text)).toBe(text)
  })
})

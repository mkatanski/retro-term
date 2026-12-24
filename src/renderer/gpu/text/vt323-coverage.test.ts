import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { isInVt323, VT323_RANGES } from './vt323-coverage'

const FILES = resolve(import.meta.dirname, '../../../../node_modules/@fontsource/vt323/files')

/** One table of a WOFF 1 file, which holds the same characters as the WOFF 2 file the app loads. */
function readTable(file: string, wanted: string): Buffer {
  const font = readFileSync(resolve(FILES, file))
  for (let index = 0; index < font.readUInt16BE(12); index++) {
    const entry = 44 + index * 20
    if (font.toString('latin1', entry, entry + 4) !== wanted) continue
    const [offset, packed, size] = [4, 8, 12].map((field) => font.readUInt32BE(entry + field)) as [number, number, number]
    const bytes = font.subarray(offset, offset + packed)
    return packed < size ? inflateSync(bytes) : bytes
  }
  throw new Error(`${file} has no ${wanted} table`)
}

/** Code points of the font's format 4 character map that lead to a glyph. */
function mappedCodePoints(file: string): number[] {
  const cmap = readTable(file, 'cmap')
  const found = new Set<number>()
  for (let table = 0; table < cmap.readUInt16BE(2); table++) {
    const start = cmap.readUInt32BE(8 + table * 8)
    if (cmap.readUInt16BE(start) !== 4) continue
    const segments = cmap.readUInt16BE(start + 6) / 2
    for (let segment = 0; segment < segments; segment++) {
      const word = (block: number): number => start + 14 + segments * 2 * block + (block > 0 ? 2 : 0) + segment * 2
      const last = cmap.readUInt16BE(word(0))
      const first = cmap.readUInt16BE(word(1))
      const rangeOffset = cmap.readUInt16BE(word(3))
      for (let code = first; code <= last && code < 0xffff; code++) {
        const glyph = rangeOffset === 0
          ? (code + cmap.readUInt16BE(word(2))) & 0xffff
          : cmap.readUInt16BE(word(3) + rangeOffset + (code - first) * 2)
        if (glyph !== 0) found.add(code)
      }
    }
  }
  return [...found]
}

describe('VT323 coverage', () => {
  it('TEXT-02: lists exactly the printable characters of the two font files the app loads', () => {
    const inFiles = ['vt323-latin-400-normal.woff', 'vt323-latin-ext-400-normal.woff'].flatMap(mappedCodePoints)
    const printable = [...new Set(inFiles)].filter((code) => code >= 0x20).sort((a, b) => a - b)
    const listed = VT323_RANGES.flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, i) => first + i))
    expect(listed).toEqual(printable)
  })

  it('TEXT-02: has all 18 Polish letters, also when decomposed', () => {
    for (const letter of 'ĄĆĘŁŃÓŚŹŻąćęłńóśźż') {
      expect(isInVt323(letter), letter).toBe(true)
      expect(isInVt323(letter.normalize('NFD').normalize('NFC')), letter).toBe(true)
    }
  })

  it('leaves everything else to the fallback fonts', () => {
    for (const char of ['漢', '✻', 'λ', '😀', '●', 'Ж']) expect(isInVt323(char), char).toBe(false)
  })

  it('needs every part of a cluster', () => {
    expect(isInVt323('x\u0301')).toBe(true)
    expect(isInVt323('x\u030c')).toBe(false)
  })
})

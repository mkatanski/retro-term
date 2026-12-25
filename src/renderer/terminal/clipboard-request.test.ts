import { describe, expect, it } from 'vitest'
import { decodeClipboard, parseClipboardRequest } from './clipboard-request'

const encode = (text: string): string => Buffer.from(text).toString('base64')
const MEGABYTE = 1024 * 1024

describe('parseClipboardRequest', () => {
  it.each(['c', '', 'p', 's', 'cs0', 's0'])('CLIP-01 takes text for %j', (target) => {
    expect(parseClipboardRequest(`${target};${encode('text')}`)).toBe(encode('text'))
  })

  it.each([
    ['a query', 'c;?'],
    ['a query for whatever there is', ';?'],
    ['nothing, which would empty the clipboard', 'c;'],
    ['a cut buffer, which macOS does not have', `0;${encode('text')}`],
    ['no target', encode('text')],
    ['more than a megabyte', `c;${encode('a'.repeat(MEGABYTE + 3))}`],
  ])('CLIP-01 refuses %s', (_, data) => {
    expect(parseClipboardRequest(data)).toBeNull()
  })

  it.each([
    ['without a line break', 'c'.repeat(300_000)],
    ['of letters that mean nothing', 'x'.repeat(300_000)],
    ['with a line break at its end', `${'c'.repeat(300_000)}\n`],
    ['with a line break in it', `${'c'.repeat(150_000)}\n${'c'.repeat(150_000)}`],
  ])('NFR-09 refuses an endless target %s, and at once', (_, target) => {
    const started = performance.now()
    expect(parseClipboardRequest(`${target};${encode('text')}`)).toBeNull()
    expect(performance.now() - started).toBeLessThan(50)
  })

  it('CLIP-01 takes a whole megabyte', () => {
    const data = encode('a'.repeat(MEGABYTE))
    expect(parseClipboardRequest(`c;${data}`)).toBe(data)
    expect(decodeClipboard(data)).toHaveLength(MEGABYTE)
    expect(decodeClipboard(encode('a'.repeat(MEGABYTE + 1)))).toBeNull()
  })
})

describe('decodeClipboard', () => {
  it('CLIP-01 reads UTF-8, padded or not', () => {
    expect(decodeClipboard(encode('zażółć\n日本'))).toBe('zażółć\n日本')
    expect(decodeClipboard(encode('a').replace(/=+$/, ''))).toBe('a')
  })

  it.each([' ', '\n', 'not base64!', 'a', '_-_-', encode('x').repeat(2)])('CLIP-01 leaves the clipboard alone for %j', (data) => {
    expect(decodeClipboard(data)).toBeNull()
  })

  it('CLIP-01 leaves the clipboard alone for bytes that are no text', () => {
    expect(decodeClipboard(Buffer.from([0xff, 0xfe, 0x00]).toString('base64'))).toBeNull()
  })
})

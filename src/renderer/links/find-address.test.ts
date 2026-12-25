import { describe, expect, it } from 'vitest'
import { findAddress } from './find-address'

/** What is found when the pointer is on the first character of `under`. */
const found = (text: string, under: string): string | null => {
  const at = text.indexOf(under)
  if (at < 0) throw new Error(`"${under}" is not in the text`)
  const address = findAddress(text, at)
  return address === null ? null : text.slice(address.from, address.to)
}

describe('findAddress', () => {
  it.each([
    'http://example.com', 'https://example.com/a/b?c=d&e=f#g', 'HTTPS://Example.com', 'ftp://example.com/file.tgz', 'file:///Users/me/a.txt',
    'file://mac.local/tmp', 'mailto:me@example.com?subject=x', 'http://localhost:5173/', 'http://[::1]:8080/x', 'https://user@example.com:8443/~me/',
    'https://pl.wikipedia.org/wiki/Zażółć_gęślą_jaźń', 'https://en.wikipedia.org/wiki/Amber_(color)', 'https://web.archive.org/web/2020/https://example.com/',
    'https://example.com/🎉/x',
  ])('LINK-01 finds %s from its first and its last character on', (address) => {
    const text = `see ${address} there`
    expect(findAddress(text, 4)).toEqual({ from: 4, to: 4 + address.length })
    expect(findAddress(text, 3 + address.length)).toEqual({ from: 4, to: 4 + address.length })
    expect(findAddress(text, 3)).toBeNull()
    expect(findAddress(text, 4 + address.length)).toBeNull()
  })

  it.each([
    ['https://a.bc.', 'https://a.bc'],
    ['https://a.bc/x, and', 'https://a.bc/x'],
    ['https://a.bc/?!?', 'https://a.bc/'],
    ['(https://a.bc/x)', 'https://a.bc/x'],
    ['(see https://a.bc/x_(y)).', 'https://a.bc/x_(y)'],
    ['https://a.bc/x(y', 'https://a.bc/x'],
    ['[https://a.bc/x]: text', 'https://a.bc/x'],
    ['{https://a.bc/x}', 'https://a.bc/x'],
    ['<https://a.bc/x>', 'https://a.bc/x'],
    ['"https://a.bc/x"', 'https://a.bc/x'],
    ["'https://a.bc/x'+y", 'https://a.bc/x'],
    ["get('https://a.bc/x')", 'https://a.bc/x'],
    ['`https://a.bc/x`', 'https://a.bc/x'],
    ['**https://a.bc/x**', 'https://a.bc/x'],
    ['„https://a.bc/x”', 'https://a.bc/x'],
    ['│https://a.bc/x│', 'https://a.bc/x'],
    ['|https://a.bc/x|', 'https://a.bc/x'],
    ['https://a.bc/x…', 'https://a.bc/x'],
    ['https://a.bc/x。', 'https://a.bc/x'],
    ['url=https://a.bc/x', 'https://a.bc/x'],
    ['git+https://a.bc/x.git', 'https://a.bc/x.git'],
    ['https://a.bc/x\\n', 'https://a.bc/x'],
  ])('LINK-01 leaves out what does not belong to it: %s', (text, address) => {
    expect(found(text, 'https')).toBe(address)
  })

  it('LINK-01 tells several addresses in one word apart', () => {
    const text = '[https://a.bc](https://d.ef/g),https://h.ij,https://k.lm'
    expect(found(text, 'a.bc')).toBe('https://a.bc')
    expect(found(text, 'd.ef')).toBe('https://d.ef/g')
    expect(found(text, 'h.ij')).toBe('https://h.ij')
    expect(found(text, 'k.lm')).toBe('https://k.lm')
    expect(findAddress(text, 0)).toBeNull()
    expect(findAddress(text, text.indexOf(']('))).toBeNull()
  })

  it.each([
    'https://', 'http://.', 'mailto:', 'mailto:me', 'mailto:@example.com', 'xhttps://a.bc', 'javascript:alert(1)', 'vscode://a.bc', 'data:text/html,x',
    'example.com', '/tmp/file', 'https:a.bc', 'file:x',
  ])('LINK-01 takes %s for no address', (text) => {
    for (let at = 0; at < text.length; at += 1) expect(findAddress(text, at)).toBeNull()
  })

  it('LINK-05 takes no address of more than 2,048 characters, and no time for one either', () => {
    const longest = `https://a.bc/${'x'.repeat(2048 - 13)}`
    expect(findAddress(longest, 100)).toEqual({ from: 0, to: 2048 })
    expect(findAddress(`${longest}x`, 100)).toBeNull()
    const started = performance.now()
    for (const part of ['x', '(', 'https://a.bc/', 'https://', ',https://', ')', '.', "'"]) findAddress(part.repeat(4096), 4000)
    expect(performance.now() - started).toBeLessThan(500)
  })

  it.each([
    ['dots behind many schemes', `${'https://.'.repeat(200)}${'.'.repeat(2200)}x`],
    ['dots within one address', `https://a.bc/${'.'.repeat(4000)}x`],
    ['quotes', `${"'https://".repeat(400)}x`],
    ['brackets', `${'https://.'.repeat(200)}${'(['.repeat(1000)}x`],
  ])('NFR-09 is done at once with %s', (_, text) => {
    const started = performance.now()
    for (const at of [0, 1000, 2000]) findAddress(text, at)
    expect(performance.now() - started).toBeLessThan(100)
  })
})

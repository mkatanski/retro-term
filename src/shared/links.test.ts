import { describe, expect, it } from 'vitest'
import { isLinkTarget, isSameHost, linkScheme, MAX_LINK_LENGTH } from './links'

describe('linkScheme', () => {
  it.each([
    ['https://example.com', 'https'],
    ['HTTP://EXAMPLE.COM', 'http'],
    ['ftp://example.com/file', 'ftp'],
    ['file:///tmp/a', 'file'],
    ['mailto:me@example.com', 'mailto'],
  ])('LINK-01 knows %s', (target, scheme) => {
    expect(linkScheme(target)).toBe(scheme)
  })

  it.each([
    'javascript:alert(1)', 'data:text/html,x', 'vscode://file/x', 'x-apple.systempreferences:', 'tel:112', 'smb://host/share',
    ' https://example.com', '\nhttps://example.com', 'https', '//example.com', '/tmp/a', '', 'httpsx://example.com',
  ])('LINK-04 does not know %j', (target) => {
    expect(linkScheme(target)).toBeNull()
  })
})

describe('isLinkTarget', () => {
  it('LINK-05 takes no more than 2,048 characters and no control characters', () => {
    const longest = `https://example.com/${'a'.repeat(MAX_LINK_LENGTH - 20)}`
    expect(longest).toHaveLength(2048)
    expect(isLinkTarget(longest)).toBe(true)
    expect(isLinkTarget(`${longest}a`)).toBe(false)
    expect(isLinkTarget('https://example.com/\x1b[31m')).toBe(false)
    expect(isLinkTarget('https://example.com/\x9b')).toBe(false)
  })
})

describe('isSameHost', () => {
  it.each([
    ['', 'mac.local', true],
    ['localhost', 'mac.local', true],
    ['LOCALHOST', 'mac.local', true],
    ['mac.local', 'mac.local', true],
    ['Mac.Local', 'mac.local', true],
    ['mac', 'mac.local', true],
    ['mac.local', 'mac', true],
    ['mac.example.com', 'mac.local', false],
    ['server', 'mac.local', false],
    ['.local', '', false],
    ['server', '', false],
  ])('SHELL-09, LINK-04 %j seen from %j: %s', (host, own, expected) => {
    expect(isSameHost(host, own)).toBe(expected)
  })
})

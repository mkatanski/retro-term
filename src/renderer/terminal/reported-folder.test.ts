import { describe, expect, it, vi } from 'vitest'
import { folderOn, parseFolder } from './reported-folder'

describe('parseFolder', () => {
  it.each([
    ['file:///tmp', { host: '', path: '/tmp' }],
    ['file://mac.local/Users/me', { host: 'mac.local', path: '/Users/me' }],
    ['FILE://localhost/', { host: 'localhost', path: '/' }],
    ['file:///Users/me/za%C5%BC%C3%B3%C5%82%C4%87%20g%C4%99%C5%9Bl%C4%85', { host: '', path: '/Users/me/zażółć gęślą' }],
    ['file:///Users/me/zażółć;a?b#c', { host: '', path: '/Users/me/zażółć;a?b#c' }],
    // Not every shell encodes what it sends.
    ['file:///tmp/100%', { host: '', path: '/tmp/100%' }],
  ])('SHELL-09 reads %s', (data, folder) => {
    expect(parseFolder(data)).toEqual(folder)
  })

  it.each([
    '', '/tmp', 'file:/tmp', 'file://host', 'http://host/tmp', 'kitty-shell-cwd://host/tmp', 'file:///tmp/%00', `file:///${'a'.repeat(1024)}`,
  ])('SHELL-09 takes %j for no folder', (data) => {
    expect(parseFolder(data)).toBeNull()
  })
})

describe('NFR-09', () => {
  it('NFR-09 decodes nothing that is longer than any path', () => {
    const decode = vi.spyOn(globalThis, 'decodeURIComponent')
    expect(parseFolder(`file:///${'%61'.repeat(1_000_000)}`)).toBeNull()
    expect(decode).not.toHaveBeenCalled()
    decode.mockRestore()
    expect(parseFolder(`file:///${'%E6%97%A5'.repeat(1000)}`)?.path).toHaveLength(1001)
  })
})

describe('folderOn', () => {
  it('SHELL-09 means nothing on another machine', () => {
    expect(folderOn('mac.local', { host: '', path: '/tmp' })).toBe('/tmp')
    expect(folderOn('mac.local', { host: 'mac.local', path: '/tmp' })).toBe('/tmp')
    expect(folderOn('mac.local', { host: 'server', path: '/tmp' })).toBeNull()
    expect(folderOn('mac.local', null)).toBeNull()
  })
})

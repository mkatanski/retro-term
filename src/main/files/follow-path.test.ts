import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import * as files from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { followPath, isOffLimits, looksOffLimits, plainPath } from './follow-path'

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof files>()
  const [lstat, readlink, realpath, open, unlink] = [vi.fn(real.lstat), vi.fn(real.readlink), vi.fn(real.realpath), vi.fn(real.open), vi.fn(real.unlink)]
  return { ...real, lstat, readlink, realpath, open, unlink, default: { ...real, lstat, readlink, realpath, open, unlink } }
})

let root: string
const at = (name: string): string => join(root, name)
/** Every path that the disk was asked about. */
const touched = (): string[] => [files.lstat, files.readlink, files.realpath, files.open, files.unlink]
  .flatMap((ask) => vi.mocked(ask).mock.calls.map(([path]) => String(path)))

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'retro-term-paths-')))
  mkdirSync(at('a/b'), { recursive: true })
  writeFileSync(at('a/b/file'), 'x')
  for (const [link, target] of [
    ['whole', at('a')], ['up', 'a/b/../b/./file'], ['chain', 'whole/b'], ['circle', 'circle'],
    ['to-net', '/net/server/share'], ['to-net-by-dots', `${'../'.repeat(20)}net/server`], ['to-to-net', 'to-net'], ['to-home', '/home/somebody'], ['to-hidden', '/.nofollow/net/server'],
  ] as const) symlinkSync(target, at(link))
})
beforeEach(() => { vi.clearAllMocks() })
afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('the path a program names (IMG-11, LINK-04)', () => {
  it('is read in one way only: without empty parts and dots, and not at all with a way back', () => {
    expect(plainPath('/tmp//a/./b/')).toBe('/tmp/a/b')
    expect(plainPath('//net/host')).toBe('/net/host')
    expect(plainPath('/./net/host')).toBe('/net/host')
    for (const path of ['/tmp/../net/host', '/..', '/tmp/a/..', 'tmp/a', '', '/', '//', '/.']) expect(plainPath(path), path).toBeNull()
    expect(plainPath('/tmp/...a/..b')).toBe('/tmp/...a/..b')
  })

  it('may not lead to other machines, devices, or the names with a meaning of their own that macOS keeps at the top', () => {
    for (const path of [
      '/net', '/net/host', '/NET/host', '/network/Servers/x', '/home/somebody', '/dev/zero', '/DEV/fd/0',
      '/.nofollow/net/host', '/.vol/1/2', '/.resolve/1/net', '/.file/id=1.2',
      '/System/Volumes/Data/net/host', '/system/volumes/data/home/x', '/System/Volumes/Data/.nofollow/x',
    ]) expect(isOffLimits(path), path).toBe(true)
    for (const path of ['/network-files/a', '/Users/me/net/a', '/Users/me/.cache/a', '/tmp/dev/a', '/System/Volumes/Data/Users/a', '/devices']) expect(isOffLimits(path), path).toBe(false)
  })

  it('may not lead there as it is written, either, for who may not ask the disk', () => {
    for (const path of ['/net/host', '//net/host', '/./net/host', '/tmp/../net/host', '/tmp/a/../../home/x', '/System/Volumes/Data/../Data/net/x']) expect(looksOffLimits(path), path).toBe(true)
    for (const path of ['/Users/me/net', '/net/../Users/me', '/Users/me/../you']) expect(looksOffLimits(path), path).toBe(false)
  })

  it('is followed through all links to where the file is', async () => {
    for (const name of ['a/b/file', 'whole/b/file', 'up', 'chain/file']) expect(await followPath(at(name)), name).toBe(at('a/b/file'))
    await expect(followPath(at('nowhere'))).rejects.toThrow('ENOENT')
    expect(await followPath(at('circle'))).toBeNull()
  })

  it('is given up before a link is taken that leads to another machine', async () => {
    for (const name of ['to-net/x', 'to-net-by-dots/x', 'to-to-net', 'to-home', 'to-hidden/x']) expect(await followPath(at(name)), name).toBeNull()
    expect(touched().filter((path) => !path.startsWith(root) && !root.startsWith(path))).toEqual([])
  })
})

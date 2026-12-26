import * as files from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPictureReader } from './read-picture-file'

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof files>()
  const [lstat, readlink, realpath, open, unlink] = [vi.fn(real.lstat), vi.fn(real.readlink), vi.fn(real.realpath), vi.fn(real.open), vi.fn(real.unlink)]
  return { ...real, lstat, readlink, realpath, open, unlink, default: { ...real, lstat, readlink, realpath, open, unlink } }
})

/** Every path that the disk was asked about. */
const touched = (): string[] => [files.lstat, files.readlink, files.realpath, files.open, files.unlink]
  .flatMap((ask) => vi.mocked(ask).mock.calls.map(([path]) => String(path)))

beforeEach(() => { vi.clearAllMocks() })

describe('a reader that is asked for another machine (IMG-11)', () => {
  it.each([
    '/net/host/x', '//net/host/x', '///net/host/x', '/./net/host/x', '/tmp/../net/host/x', '/tmp/./../net/host/x', '/.//net/host/x', '/net/../net/host/x', '/NET/host/x',
    '/home/somebody/x', '/System/Volumes/Data/net/host/x', '/.nofollow/net/host/x', '//dev//zero',
  ])('does not even look for %s', async (path) => {
    const read = createPictureReader({ isOn: () => true, temporaryFolders: [tmpdir(), '/tmp'] })
    for (const kind of ['file', 'temporary'] as const) expect(await read({ path, offset: 0, size: 0, kind, isRaw: false })).toBeNull()
    expect(touched()).toEqual([])
  })
})

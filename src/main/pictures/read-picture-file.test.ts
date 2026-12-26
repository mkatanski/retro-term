import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PictureFileRequest } from '@shared/ipc'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPictureReader } from './read-picture-file'

let root: string
let isOn = true
const at = (name: string): string => join(root, name)
const reader = () => createPictureReader({ isOn: () => isOn, temporaryFolders: [at('tmp'), at('no such folder')] })
const ask = (name: string, change: Partial<PictureFileRequest> = {}): PictureFileRequest =>
  ({ path: name.startsWith('/') ? name : at(name), offset: 0, size: 0, kind: 'file', isRaw: false, ...change })
const read = async (name: string, change?: Partial<PictureFileRequest>): Promise<string | null> => {
  const bytes = await reader()(ask(name, change))
  return bytes === null ? null : Buffer.from(bytes).toString('latin1')
}
/** Begins like a PNG; nobody here looks further. */
const PICTURE = '\x89PNG\r\n\x1a\n0123456789'
const write = (name: string, text = PICTURE): void => { writeFileSync(at(name), text, 'latin1') }

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'retro-term-pictures-')))
  for (const folder of ['tmp', 'home', 'tmp/tty-graphics-protocol']) mkdirSync(at(folder), { recursive: true })
  for (const name of ['home/a.png', 'home/tty-graphics-protocol.png', 'home/secret.png', 'tmp/plain']) write(name)
  write('home/notes.txt', 'Nobody may know of these')
  write('home/short', '\x89PNG')
  writeFileSync(at('home/empty.png'), '')
  write('home/large.png')
  truncateSync(at('home/large.png'), 32 * 1024 * 1024 + 1)
  write('home/largest.png')
  truncateSync(at('home/largest.png'), 32 * 1024 * 1024)
  chmodSync(at('home/secret.png'), 0)
  symlinkSync(at('home/a.png'), at('home/link.png'))
  symlinkSync(at('home'), at('folder'))
  symlinkSync(at('home/loop'), at('home/loop'))
  symlinkSync('/dev/zero', at('home/zero.png'))
  symlinkSync(at('tmp'), at('other-tmp'))
  symlinkSync(at('home'), at('tmp-of-home'))
  execFileSync('mkfifo', [at('home/pipe.png')])
})
afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('reading the files of pictures (IMG-11)', () => {
  it('reads a file, a part of it, and what symbolic links lead to', async () => {
    expect(await read('home/a.png')).toBe(PICTURE)
    expect(await read('home/a.png', { size: 9 })).toBe(PICTURE.slice(0, 9))
    expect(await read('home/tty-graphics-protocol.png', { isRaw: true, offset: 10, size: 3 })).toBe('234')
    expect(await read('home/tty-graphics-protocol.png', { isRaw: true, offset: 15 })).toBe('789')
    expect(await read('home/link.png')).toBe(PICTURE)
    expect(await read('folder/link.png')).toBe(PICTURE)
    // Shells write that when the name of a folder ends with a slash.
    expect(await reader()(ask(`${root}//home/./a.png`))).not.toBeNull()
    expect(await reader()(ask(`${root}/tmp/../home/a.png`))).toBeNull()
  })

  it.each([
    ['is not there', 'home/nowhere.png'], ['is in no folder', 'nowhere/a.png'], ['may not be read', 'home/secret.png'], ['is empty', 'home/empty.png'], ['is a folder', 'home'],
    ['leads around in circles', 'home/loop'], ['is a pipe that nobody writes to', 'home/pipe.png'], ['is a device', '/dev/zero'], ['leads to a device', 'home/zero.png'],
    ['is a number of an open file', '/dev/fd/0'], ['is on another machine', '/net/server/share/a.png'], ['is too large', 'home/large.png'],
    ['is no picture', 'home/notes.txt'], ['is shorter than the beginning of one', 'home/short'],
  ])('answers in the same way for what %s', async (_, name) => {
    expect(await read(name)).toBeNull()
  })

  it('takes no more of a file than there is, and none that is larger than a picture may be', async () => {
    for (const change of [{ offset: 18 }, { offset: 19 }, { size: 19 }, { offset: 5, size: 14 }]) expect(await read('home/tty-graphics-protocol.png', { isRaw: true, ...change })).toBeNull()
    expect(await read('home/a.png', { offset: 1 })).toBeNull()
    expect((await reader()(ask('home/largest.png')))?.length).toBe(32 * 1024 * 1024)
    // A part of a large one is no more than its size.
    expect((await reader()(ask('home/large.png', { size: 50 })))?.length).toBe(50)
  })

  it('reads bare pixels only from files that are named for a terminal, they or their folder: any other file would pass for some', async () => {
    mkdirSync(at('tmp/tty-graphics-protocol/deep/deeper'), { recursive: true })
    for (const name of ['home/tty-graphics-protocol.png', 'tmp/tty-graphics-protocol-raw', 'tmp/tty-graphics-protocol/raw']) {
      write(name, '0123456789')
      expect(await read(name, { isRaw: true }), name).toBe('0123456789')
    }
    symlinkSync(at('home/a.png'), at('home/tty-graphics-protocol-link'))
    write('tmp/tty-graphics-protocol/deep/deeper/raw')
    // There or not, whatever its size and the size that is asked for: the same.
    for (const name of ['home/a.png', 'tmp/plain', 'tmp/nowhere', 'tmp/tty-graphics-protocol/deep/deeper/raw', 'home/tty-graphics-protocol-link']) {
      for (const change of [{}, { size: 10 }, { size: 11 }, { offset: 3 }, { kind: 'temporary' as const }]) expect(await read(name, { ...change, isRaw: true }), name).toBeNull()
    }
    expect(existsSync(at('tmp/plain'))).toBe(true)
  })

  it('reads nothing while the user has it switched off', async () => {
    isOn = false
    expect(await read('home/a.png')).toBeNull()
    isOn = true
  })

  it('deletes a temporary file that was made for a terminal, in a folder for such files', async () => {
    for (const [name, isTemporary, path] of [
      ['tmp/tty-graphics-protocol-1', true, 'tmp/tty-graphics-protocol-1'],
      ['tmp/tty-graphics-protocol/2', true, 'tmp/tty-graphics-protocol/2'],
      ['tmp/tty-graphics-protocol-3', true, 'other-tmp/tty-graphics-protocol-3'],
      ['tmp/tty-graphics-protocol-4', false, 'tmp/tty-graphics-protocol-4'],
      ['tmp/other', true, 'tmp/other'],
      ['home/tty-graphics-protocol-5', true, 'home/tty-graphics-protocol-5'],
      ['home/tty-graphics-protocol-6', true, 'tmp-of-home/tty-graphics-protocol-6'],
    ] as const) {
      write(name)
      expect(await read(`${root}/${path}`, { kind: isTemporary ? 'temporary' : 'file' })).toBe(PICTURE)
      const isDeleted = isTemporary && name.startsWith('tmp/tty-graphics-protocol')
      expect(existsSync(at(name)), name).toBe(!isDeleted)
    }
  })

  it('never deletes what a link in a temporary folder leads to, whatever the link is called', async () => {
    write('home/mine.png')
    symlinkSync(at('home/mine.png'), at('tmp/tty-graphics-protocol-link'))
    write('tmp/unrelated')
    symlinkSync(at('tmp/unrelated'), at('tmp/tty-graphics-protocol-other'))
    for (const name of ['tmp/tty-graphics-protocol-link', 'tmp/tty-graphics-protocol-other']) expect(await read(name, { kind: 'temporary' })).toBe(PICTURE)
    for (const name of ['home/mine.png', 'tmp/unrelated']) expect(existsSync(at(name))).toBe(true)
  })

  it('keeps a temporary file that it could not read', async () => {
    write('tmp/tty-graphics-protocol-7')
    expect(await read('tmp/tty-graphics-protocol-7', { kind: 'temporary', size: 99 })).toBeNull()
    expect(existsSync(at('tmp/tty-graphics-protocol-7'))).toBe(true)
  })

  it('NFR-09: works on two files at a time, and turns away who asks for more than a screenful of them', async () => {
    const readFile = reader()
    const results = await Promise.all(Array.from({ length: 40 }, () => readFile(ask('home/a.png'))))
    expect(results.filter((bytes) => bytes !== null)).toHaveLength(18)
    expect(await readFile(ask('home/a.png'))).not.toBeNull()
  })
})

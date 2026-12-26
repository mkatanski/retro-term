import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import * as files from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { looksOffLimits } from '../files/follow-path'
import { createFileFinder, type FileFinder } from './file-finder'

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof files>()
  const [lstat, readlink, realpath, stat] = [vi.fn(real.lstat), vi.fn(real.readlink), vi.fn(real.realpath), vi.fn(real.stat)]
  return { ...real, lstat, readlink, realpath, stat, default: { ...real, lstat, readlink, realpath, stat } }
})
const DISK = [files.lstat, files.readlink, files.realpath, files.stat]

let root: string
let home: string
let job: () => Promise<string | null>
let asked: string[]
let find: FileFinder

beforeAll(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'retro-term-look-up-')))
  home = join(root, 'home')
  mkdirSync(join(root, 'work/src'), { recursive: true })
  mkdirSync(home)
  for (const name of ['work/notes.txt', 'work/my file.txt', 'work/file.txt', 'work/src/app.ts', 'work/a:12', 'home/own.txt', 'zażółć.md']) writeFileSync(join(root, name), 'x')
  symlinkSync(join(root, 'work/notes.txt'), join(root, 'work/link'))
  symlinkSync(join(root, 'nowhere'), join(root, 'work/dangling'))
  symlinkSync('/dev/null', join(root, 'work/null'))
  symlinkSync('/net/server/share', join(root, 'work/to-net'))
})
afterAll(() => { rmSync(root, { recursive: true, force: true }) })
beforeEach(() => {
  vi.clearAllMocks()
  asked = []
  job = () => Promise.resolve(null)
  find = createFileFinder({
    home, host: () => 'mac.local',
    jobOf: (session) => {
      asked.push(session)
      return job()
    },
  })
})

const named = (...names: string[]) => find({ session: 'one', folder: join(root, 'work'), names }, null)

describe('createFileFinder', () => {
  it.each([
    ['notes.txt', 'work/notes.txt', 'notes.txt'],
    ['./notes.txt', 'work/notes.txt', 'notes.txt'],
    ['src', 'work/src', 'src'],
    ['src/app.ts', 'work/src/app.ts', 'app.ts'],
    ['../zażółć.md', 'zażółć.md', 'zażółć.md'],
    ['~/own.txt', 'home/own.txt', 'own.txt'],
    ['src/app.ts:12', 'work/src/app.ts', 'app.ts'],
    ['src/app.ts:12:7', 'work/src/app.ts', 'app.ts'],
    ['a:12', 'work/a:12', 'a:12'],
    ['link', 'work/notes.txt', 'link'],
  ])('APP-16 finds %s from the folder of the shell', async (name, path, shown) => {
    expect(await named(name)).toEqual({ path: join(root, path), name: shown })
  })

  it('APP-16 finds a file by its whole path, also when the shell has not said where it is', async () => {
    const path = join(root, 'work/notes.txt')
    expect(await find({ session: 'one', folder: null, names: [path] }, null)).toEqual({ path, name: 'notes.txt' })
    expect(await find({ session: 'one', folder: null, names: ['notes.txt'] }, null)).toBeNull()
  })

  it('APP-16 takes the first name that exists', async () => {
    expect(await named('see my file.txt', 'my file.txt', 'file.txt')).toMatchObject({ name: 'my file.txt' })
  })

  it.each(['nowhere.txt', 'dangling', 'null', '/dev/null', '/net/server/share', '/Network/x', '//server/x', '~other/own.txt', 'notes.txt/x', 'x'.repeat(1000)])(
    'APP-16 there is nothing to show for %j', async (name) => {
      expect(await named(name)).toBeNull()
      expect(asked).toEqual([])
    },
  )

  it.each(['ssh', 'mosh-client', 'docker', 'kubectl', 'telnet'])('APP-16 what %s prints names no file of this machine', async (program) => {
    job = () => Promise.resolve(program)
    expect(await named('notes.txt')).toBeNull()
    expect(asked).toEqual(['one'])
  })

  it.each(['vim', 'less', 'node'])('APP-16 what %s prints does', async (program) => {
    job = () => Promise.resolve(program)
    expect(await named('notes.txt')).not.toBeNull()
  })

  it('APP-16 the file that a link leads to comes first, if it is on this machine', async () => {
    const link = pathToFileURL(join(root, 'zażółć.md')).href
    const ask = (target: string) => find({ session: 'one', folder: join(root, 'work'), names: ['notes.txt'] }, target)
    expect(await ask(link)).toMatchObject({ name: 'zażółć.md' })
    expect(await ask(link.replace('file://', 'file://mac'))).toMatchObject({ name: 'zażółć.md' })
    expect(await ask(link.replace('file://', 'file://server'))).toBeNull()
    expect(await ask('https://example.com/notes.txt')).toMatchObject({ name: 'notes.txt' })
    expect(await ask('file://[')).toMatchObject({ name: 'notes.txt' })
  })

  it.each(['/net/server/x', '/./net/server/x', '/tmp/../net/server/x', '//net/server/x', '/home/somebody/x', '/System/Volumes/Data/net/server/x', '/.nofollow/net/server/x', '../../../../../../../../../../net/server/x', 'to-net/x'])(
    'APP-16 no other machine is looked for because a text names %s', async (name) => {
      expect(await named(name)).toBeNull()
      const touched = DISK.flatMap((ask) => vi.mocked(ask).mock.calls.map(([path]) => String(path)))
      expect(touched.filter(looksOffLimits)).toEqual([])
    },
  )

  it('APP-16 a disk that gives no answer is asked once, not again with every menu', async () => {
    const real = vi.mocked(files.lstat).getMockImplementation()
    let answer: (error: Error) => void = () => undefined
    vi.mocked(files.lstat).mockImplementation(() => new Promise((_resolve, reject) => { answer = reject }))
    const impatient = createFileFinder({ home, host: () => 'mac', jobOf: job, limit: 20 })
    const ask = () => impatient({ session: 'one', folder: join(root, 'work'), names: ['notes.txt'] }, null)
    try {
      for (let menu = 0; menu < 6; menu += 1) expect(await ask()).toBeNull()
      expect(files.lstat).toHaveBeenCalledTimes(1)
    } finally {
      if (real !== undefined) vi.mocked(files.lstat).mockImplementation(real)
    }
    answer(new Error('The server is gone for good'))
    await vi.waitFor(async () => { expect(await ask()).toMatchObject({ name: 'notes.txt' }) })
  })

  it('APP-16 the menu does not wait for a disk or a process that gives no answer', async () => {
    job = () => new Promise(() => undefined)
    const impatient = createFileFinder({ home, host: () => 'mac', jobOf: job, limit: 20 })
    expect(await impatient({ session: 'one', folder: join(root, 'work'), names: ['notes.txt'] }, null)).toBeNull()
  })
})

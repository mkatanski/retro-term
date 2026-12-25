import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSocketFolder, keepFresh, removeSocketFolder, removeStaleFolders, reopenSocketFolder } from './socket-folder'

const MINE = process.getuid?.() ?? -1

describe('API-01 the folder of the socket', () => {
  let parent = ''

  beforeEach(() => {
    parent = mkdtempSync(join(tmpdir(), 'rt-'))
  })
  afterEach(() => {
    rmSync(parent, { recursive: true, force: true })
  })

  it('is new each time and open to the user alone, whatever the umask', () => {
    const before = process.umask(0)
    const [one, two] = [createSocketFolder([parent]), createSocketFolder([parent])]
    process.umask(before)
    expect(one).not.toBe(two)
    for (const path of [one, two]) {
      expect(path).not.toBeNull()
      expect(statSync(dirname(path ?? '')).mode & 0o777).toBe(0o700)
      expect(existsSync(path ?? '')).toBe(false)
    }
  })

  it('goes elsewhere when the path would be longer than a socket may have, or the folder cannot be made', () => {
    const long = join(parent, 'x'.repeat(60))
    const closed = join(parent, 'closed')
    mkdirSync(long)
    mkdirSync(closed)
    chmodSync(closed, 0o500)
    const path = createSocketFolder([long, closed, join(parent, 'missing'), parent])
    expect(dirname(dirname(path ?? ''))).toBe(parent)
    expect(readdirSync(long)).toEqual([])
    expect(createSocketFolder([long])).toBeNull()
  })

  it('has a path that a socket really can have, even at its longest', async () => {
    // 103 bytes in all.
    const room = 103 - `${parent}//retro-term-api-${process.pid}-XXXXXX/s`.length
    const deep = join(parent, 'x'.repeat(room))
    mkdirSync(deep)
    const path = createSocketFolder([deep]) ?? ''
    expect(path).toHaveLength(103)
    const server = createServer()
    await new Promise<void>((resolve, reject) => { server.once('error', reject).listen(path, resolve) })
    server.close()
  })

  it('is gone afterwards, with the socket', () => {
    const path = createSocketFolder([parent]) ?? ''
    writeFileSync(path, '')
    removeSocketFolder(path)
    expect(readdirSync(parent)).toEqual([])
    removeSocketFolder(path)
  })

  it('is not taken for old by macOS, which clears its temporary folder of what nobody has touched for 3 days', () => {
    const path = createSocketFolder([parent]) ?? ''
    writeFileSync(path, '')
    const old = new Date('2020-01-01')
    for (const each of [path, dirname(path)]) utimesSync(each, old, old)
    keepFresh(path)
    for (const each of [path, dirname(path)]) expect(statSync(each).atime.getFullYear()).toBeGreaterThan(2020)
    removeSocketFolder(path)
    keepFresh(path)
  })

  it('is made again when it was cleared away, but never taken from somebody else', () => {
    const path = createSocketFolder([parent]) ?? ''
    const folder = dirname(path)
    expect(reopenSocketFolder(path)).toBe(true)
    removeSocketFolder(path)
    expect(reopenSocketFolder(path)).toBe(true)
    expect(statSync(folder).mode & 0o777).toBe(0o700)

    expect(reopenSocketFolder(path, MINE + 1)).toBe(false)
    chmodSync(folder, 0o755)
    expect(reopenSocketFolder(path)).toBe(false)
    removeSocketFolder(path)
    const other = join(parent, 'other')
    mkdirSync(other, { mode: 0o700 })
    symlinkSync(other, folder)
    expect(reopenSocketFolder(path)).toBe(false)
    expect(reopenSocketFolder(join(parent, 'missing', 'folder', 's'))).toBe(false)
  })

  describe('left behind by a crash', () => {
    const folder = (pid: number, name = 'abcdef'): string => {
      const path = join(parent, `retro-term-api-${pid}-${name}`)
      mkdirSync(path, { mode: 0o700 })
      writeFileSync(join(path, 's'), '')
      return path
    }

    it('goes when its app no longer runs, and only then', () => {
      const [dead, alive] = [folder(4242), folder(4243)]
      removeStaleFolders([parent, join(parent, 'missing')], { uid: MINE, isAlive: (pid) => pid === 4243 })
      expect(existsSync(dead)).toBe(false)
      expect(existsSync(alive)).toBe(true)
    })

    it('stays when there is anything else in it, when it is no folder, or belongs to somebody else', () => {
      const strange = folder(4242)
      writeFileSync(join(strange, 'precious'), '')
      const target = join(parent, 'target')
      mkdirSync(target)
      writeFileSync(join(target, 's'), '')
      symlinkSync(target, join(parent, 'retro-term-api-4242-ghijkl'))
      mkdirSync(join(parent, 'retro-term-api-notes'))
      removeStaleFolders([parent], { uid: MINE, isAlive: () => false })
      expect(existsSync(join(strange, 'precious'))).toBe(true)
      expect(existsSync(join(target, 's'))).toBe(true)
      expect(existsSync(join(parent, 'retro-term-api-notes'))).toBe(true)

      const theirs = folder(4242, 'theirs')
      removeStaleFolders([parent], { uid: MINE + 1, isAlive: () => false })
      expect(existsSync(join(theirs, 's'))).toBe(true)
    })

    it('is recognised by the names this app gives', () => {
      const path = dirname(createSocketFolder([parent]) ?? '')
      const isAlive = vi.fn(() => true)
      removeStaleFolders([parent], { uid: MINE, isAlive })
      expect(isAlive).toHaveBeenCalledExactlyOnceWith(process.pid)
      expect(existsSync(path)).toBe(true)
      expect(basename(path)).toMatch(/^retro-term-api-\d+-\w{6}$/)
    })
  })
})

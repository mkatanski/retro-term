import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JsonFile, SAVE_DELAY_MS } from './json-file'

describe('SET-03 JsonFile', () => {
  let dir: string
  let path: string
  const saved = (): unknown => JSON.parse(readFileSync(path, 'utf8'))

  beforeEach(() => {
    vi.useFakeTimers()
    dir = mkdtempSync(join(tmpdir(), 'retro-term-json-'))
    path = join(dir, 'settings.json')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    chmodSync(dir, 0o755)
    rmSync(dir, { recursive: true })
  })

  it('reads what it has saved', () => {
    const file = new JsonFile(path)
    file.save({ a: 1 })
    file.flush()
    expect(new JsonFile(path).read()).toEqual({ a: 1 })
  })

  it('is undefined and creates nothing when the file is missing', () => {
    expect(new JsonFile(path).read()).toBeUndefined()
    expect(readdirSync(dir)).toEqual([])
  })

  it.each(['', '{"phosphor": "gre', 'null', '[1]', '"text"'])('keeps a damaged file (%j) as a backup', (content) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    writeFileSync(path, content)
    expect(new JsonFile(path).read()).toBeUndefined()
    expect(readFileSync(`${path}.damaged`, 'utf8')).toBe(content)
    expect(existsSync(path)).toBe(false)
    expect(warn).toHaveBeenCalledOnce()
  })

  it('does not stop the app when the file can be neither read nor moved', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    mkdirSync(path)
    mkdirSync(`${path}.damaged/full`, { recursive: true })
    expect(new JsonFile(path).read()).toBeUndefined()
  })

  it('writes once after a burst of changes, with the last value', () => {
    const file = new JsonFile(path)
    for (let value = 1; value <= 50; value++) {
      file.save({ value })
      vi.advanceTimersByTime(5)
    }
    expect(existsSync(path)).toBe(false)
    vi.advanceTimersByTime(SAVE_DELAY_MS)
    expect(saved()).toEqual({ value: 50 })
  })

  it('writes during a drag that never pauses', () => {
    const file = new JsonFile(path)
    for (let value = 1; value <= 1000; value++) {
      file.save({ value })
      vi.advanceTimersByTime(10)
    }
    expect(existsSync(path)).toBe(true)
  })

  it('writes pending changes at once on flush, and nothing when there are none', () => {
    const file = new JsonFile(path)
    file.flush()
    expect(existsSync(path)).toBe(false)
    file.save({ value: 1 })
    file.flush()
    expect(saved()).toEqual({ value: 1 })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('APP-18 keeps others from reading a private file, even one that was open to them', () => {
    writeFileSync(path, '{}', { mode: 0o644 })
    const file = new JsonFile(path, 0o600)
    file.save({ value: 1 })
    file.flush()
    expect(statSync(path).mode & 0o777).toBe(0o600)
  })

  it('REMOTE-22 writes at once what must not come back, and says whether the disk has taken it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const file = new JsonFile(path)
    file.save({ value: 1 })
    expect(file.write({ value: 2 })).toBe(true)
    // What was waiting to be saved is older.
    vi.advanceTimersByTime(SAVE_DELAY_MS)
    expect([saved(), vi.getTimerCount()]).toEqual([{ value: 2 }, 0])
    file.remove()
    file.remove()
    expect(existsSync(path)).toBe(false)
    chmodSync(dir, 0o555)
    expect(file.write({ value: 3 })).toBe(false)
    expect(warn).toHaveBeenCalledOnce()
    // In a folder that takes no changes a file cannot be removed, and must not go on saying what it said.
    chmodSync(dir, 0o755)
    file.write({ value: 4 })
    chmodSync(dir, 0o555)
    file.remove()
    chmodSync(dir, 0o755)
    expect(new JsonFile(path).read()).toBeUndefined()
  })

  it('survives a disk it cannot write to', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    chmodSync(dir, 0o555)
    const file = new JsonFile(path)
    file.save({ value: 1 })
    file.flush()
    expect(warn).toHaveBeenCalledOnce()
  })
})

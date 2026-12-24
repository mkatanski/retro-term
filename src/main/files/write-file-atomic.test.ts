import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { writeFileAtomic } from './write-file-atomic'

describe('writeFileAtomic', () => {
  const dir = mkdtempSync(join(tmpdir(), 'retro-term-files-'))
  afterAll(() => {
    rmSync(dir, { recursive: true })
  })

  it('creates missing folders, replaces the file as a whole and leaves nothing else behind', () => {
    const file = join(dir, 'a/b/file.txt')
    writeFileAtomic(file, 'one')
    const first = statSync(file).ino
    writeFileAtomic(file, 'two')
    expect(readFileSync(file, 'utf8')).toBe('two')
    expect(statSync(file).ino).not.toBe(first)
    expect(readdirSync(join(dir, 'a/b'))).toEqual(['file.txt'])
  })

  it('removes the temporary file when the target cannot be replaced', () => {
    writeFileAtomic(join(dir, 'taken/inside'), '')
    expect(() => {
      writeFileAtomic(join(dir, 'taken'), 'x')
    }).toThrow()
    expect(readdirSync(dir).filter((name) => name.includes('tmp'))).toEqual([])
  })
})

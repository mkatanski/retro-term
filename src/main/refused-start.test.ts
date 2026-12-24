import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { explainRefusedStart } from './refused-start'

describe('SET-03 explainRefusedStart', () => {
  let folder: string
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'retro-term-refused-'))
  })
  afterEach(() => {
    chmodSync(folder, 0o700)
    rmSync(folder, { recursive: true })
  })

  it('has nothing to say when another instance is the reason', () => {
    expect(explainRefusedStart(folder)).toBeNull()
  })

  it('names a folder that cannot be written', () => {
    chmodSync(folder, 0o555)
    expect(explainRefusedStart(folder)).toContain(folder)
  })

  it('names a folder that is not there or not a folder', () => {
    expect(explainRefusedStart(join(folder, 'missing'))).toContain('missing')
    writeFileSync(join(folder, 'file'), '')
    expect(explainRefusedStart(join(folder, 'file'))).toContain('file')
  })
})

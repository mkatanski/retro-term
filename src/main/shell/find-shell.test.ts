import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { findShell, isExecutableFile, shellKind } from './find-shell'

describe('SHELL-01 findShell', () => {
  const installed = (...paths: string[]) => (path: string) => paths.includes(path)

  it('prefers the override, then $SHELL, then the shell of the account, then zsh', () => {
    const env = { RETRO_TERM_SHELL: '/a/fish', SHELL: '/bin/bash' }
    expect(findShell(env, '/bin/ksh', installed('/a/fish', '/bin/bash', '/bin/ksh', '/bin/zsh'))).toBe('/a/fish')
    expect(findShell(env, '/bin/ksh', installed('/bin/bash', '/bin/ksh', '/bin/zsh'))).toBe('/bin/bash')
    expect(findShell(env, '/bin/ksh', installed('/bin/ksh', '/bin/zsh'))).toBe('/bin/ksh')
    expect(findShell(env, null, installed('/bin/zsh'))).toBe('/bin/zsh')
    expect(findShell({}, null, installed('/bin/zsh'))).toBe('/bin/zsh')
  })

  it('names everything it tried when nothing can be started', () => {
    expect(() => findShell({ SHELL: '/gone' }, null, () => false)).toThrow('No usable shell found, tried: /gone, /bin/zsh')
  })
})

describe('isExecutableFile', () => {
  const dir = mkdtempSync(join(tmpdir(), 'retro-term-shell-'))
  afterAll(() => {
    rmSync(dir, { recursive: true })
  })

  it('accepts only absolute paths of files that may be executed', () => {
    const script = join(dir, 'script')
    const text = join(dir, 'text')
    writeFileSync(script, '')
    chmodSync(script, 0o755)
    writeFileSync(text, '')
    chmodSync(text, 0o644)
    expect(isExecutableFile(script)).toBe(true)
    expect(isExecutableFile('/bin/zsh')).toBe(true)
    expect(isExecutableFile(text)).toBe(false)
    expect(isExecutableFile(dir)).toBe(false)
    expect(isExecutableFile(join(dir, 'missing'))).toBe(false)
    expect(isExecutableFile('zsh')).toBe(false)
  })
})

describe('shellKind', () => {
  it('knows zsh and bash in all their file names', () => {
    expect(shellKind('/bin/zsh')).toBe('zsh')
    expect(shellKind('/opt/homebrew/bin/zsh-5.9')).toBe('zsh')
    expect(shellKind('/opt/homebrew/bin/bash')).toBe('bash')
    expect(shellKind('/usr/local/bin/bash-5.3')).toBe('bash')
  })

  it('leaves every other shell alone', () => {
    for (const path of ['/bin/sh', '/opt/homebrew/bin/fish', '/bin/ksh', '/x/bashful', '/zsh/nu']) expect(shellKind(path)).toBe('other')
  })
})

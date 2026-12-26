import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { findShell, isExecutableFile, shellKind } from './find-shell'

describe('SHELL-01 findShell', () => {
  const installed = (...paths: string[]) => (path: string) => paths.includes(path)
  const env = { RETRO_TERM_SHELL: '/a/fish', SHELL: '/bin/bash' }
  const choice = { env, chosen: '/b/nu', account: '/bin/ksh' }

  it('prefers the override, then the setting, then $SHELL, then the shell of the account, then zsh', () => {
    const all = ['/a/fish', '/b/nu', '/bin/bash', '/bin/ksh', '/bin/zsh']
    for (const [index, expected] of all.entries()) expect(findShell(choice, installed(...all.slice(index)))).toBe(expected)
    expect(findShell({ env: {}, chosen: '', account: null }, installed('/bin/zsh'))).toBe('/bin/zsh')
  })

  it('APP-17 the shell a channel had before the restart comes before the setting, but not before the override', () => {
    const before = { ...choice, before: '/c/bash' }
    for (const [index, expected] of ['/a/fish', '/c/bash', '/b/nu'].entries()) {
      expect(findShell(before, installed(...['/a/fish', '/c/bash', '/b/nu'].slice(index)))).toBe(expected)
    }
  })

  it('SHELL-10 an empty setting stands for the shell of the system', () => {
    expect(findShell({ env: { SHELL: '/bin/bash' }, chosen: '', account: null }, () => true)).toBe('/bin/bash')
  })

  it('names everything it tried when nothing can be started', () => {
    expect(() => findShell({ env: { SHELL: '/gone' }, chosen: '/gone/too', account: null }, () => false)).toThrow(
      'No usable shell found, tried: /gone/too, /gone, /bin/zsh',
    )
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
  it.each([
    ['zsh', ['/bin/zsh', '/opt/homebrew/bin/zsh-5.9']],
    ['bash', ['/opt/homebrew/bin/bash', '/usr/local/bin/bash-5.3']],
    ['fish', ['/opt/homebrew/bin/fish', '/usr/local/bin/fish-4.1']],
    ['nushell', ['/opt/homebrew/bin/nu', '/Users/me/.cargo/bin/nu']],
  ])('SHELL-12 knows %s in all its file names', (kind, paths) => {
    for (const path of paths) expect(shellKind(path)).toBe(kind)
  })

  it('leaves every other shell alone', () => {
    for (const path of ['/bin/sh', '/bin/ksh', '/bin/tcsh', '/x/bashful', '/zsh/xonsh', '/x/numfmt']) expect(shellKind(path)).toBe('other')
  })
})

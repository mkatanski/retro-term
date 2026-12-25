import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { findShells, listShells, type ShellPlaces } from './shell-list'

/** A machine with these programs, given as path -> real file. */
function machine(files: Readonly<Record<string, string>>, etcShells = ''): ShellPlaces {
  return { home: '/Users/me', user: 'me', etcShells: () => etcShells, realFile: (path) => files[path] ?? null }
}
const own = (...paths: string[]): Record<string, string> => Object.fromEntries(paths.map((path) => [path, path]))

describe('SHELL-10 findShells', () => {
  it('reads /etc/shells and leaves out what is not there', () => {
    const etcShells = '# List of acceptable shells\n\n/bin/bash\n  /bin/zsh  \n/bin/ksh # old\n/gone/fish\nrelative/sh\n'
    expect(findShells(machine(own('/bin/bash', '/bin/zsh', '/bin/ksh', 'relative/sh'), etcShells), '')).toEqual([
      { path: '/bin/bash', name: 'bash', integrated: true },
      { path: '/bin/zsh', name: 'zsh', integrated: true },
      { path: '/bin/ksh', name: 'ksh', integrated: false },
    ])
  })

  it('looks where Homebrew, MacPorts, Nix and Cargo put programs', () => {
    const places = [
      '/opt/homebrew/bin/fish', '/usr/local/bin/elvish', '/opt/local/bin/mksh', '/Users/me/.cargo/bin/nu', '/Users/me/.nix-profile/bin/xonsh',
      '/run/current-system/sw/bin/yash', '/etc/profiles/per-user/me/bin/dash', '/nix/var/nix/profiles/default/bin/osh',
    ]
    expect(findShells(machine(own(...places)), '').map(({ path }) => path).sort()).toEqual([...places].sort())
  })

  it('lists each shell once by its real file, under the path that an upgrade does not change', () => {
    const cellar = '/opt/homebrew/Cellar/bash/5.3/bin/bash'
    const files = { '/opt/homebrew/bin/bash': cellar, '/usr/local/bin/bash': cellar, '/Users/me/.nix-profile/bin/zsh': '/bin/zsh', ...own('/bin/zsh') }
    expect(findShells(machine(files, '/bin/zsh\n'), '').map(({ path }) => path)).toEqual(['/opt/homebrew/bin/bash', '/bin/zsh'])
  })

  it('tells two shells of one name apart by where they come from', () => {
    const files = own('/bin/bash', '/opt/homebrew/bin/bash', '/usr/local/bin/bash', '/opt/local/bin/bash', '/Users/me/.nix-profile/bin/bash', '/odd/bin/bash', '/bin/zsh')
    expect(findShells(machine(files, '/bin/bash\n/bin/zsh\n/odd/bin/bash\n'), '').map(({ name }) => name)).toEqual([
      'bash (macOS)', 'bash (/odd/bin)', 'bash (Homebrew)', 'bash (/usr/local)', 'bash (MacPorts)', 'bash (Nix)', 'zsh',
    ])
  })

  it('gives two of the same name and origin their folders', () => {
    const files = own('/Users/me/.nix-profile/bin/fish', '/run/current-system/sw/bin/fish')
    expect(findShells(machine(files), '').map(({ name }) => name)).toEqual(['fish (/Users/me/.nix-profile/bin)', 'fish (/run/current-system/sw/bin)'])
  })

  it('contains the chosen shell wherever it is, and under the path it was chosen by', () => {
    const files = { '/Users/me/bin/myshell': '/Users/me/bin/myshell', '/Users/me/bin/z': '/bin/zsh', ...own('/bin/zsh') }
    expect(findShells(machine(files, '/bin/zsh\n'), '/Users/me/bin/myshell').map(({ path }) => path)).toEqual(['/bin/zsh', '/Users/me/bin/myshell'])
    expect(findShells(machine(files, '/bin/zsh\n'), '/Users/me/bin/z').map(({ path }) => path)).toEqual(['/Users/me/bin/z'])
  })

  it('does not contain a chosen shell that is gone, which is how the page knows', () => {
    expect(findShells(machine(own('/bin/zsh'), '/bin/zsh\n'), '/opt/homebrew/bin/fish').map(({ path }) => path)).toEqual(['/bin/zsh'])
  })

  it('has the shells with integration first, each group by name', () => {
    const files = own('/bin/csh', '/bin/bash', '/bin/dash', '/bin/zsh', '/opt/homebrew/bin/fish')
    expect(findShells(machine(files, '/bin/zsh\n/bin/dash\n/bin/csh\n/bin/bash\n'), '').map(({ name }) => name)).toEqual(['bash', 'fish', 'zsh', 'csh', 'dash'])
  })
})

describe('SHELL-10 listShells', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'retro-term-shells-')))
  afterAll(() => {
    rmSync(root, { recursive: true })
  })
  const put = (name: string, mode = 0o755): string => {
    const path = join(root, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, '')
    chmodSync(path, mode)
    return path
  }

  it('finds what is on this machine, and says what an empty setting stands for', () => {
    const { system, shells } = listShells({ env: { SHELL: '/bin/bash' }, chosen: '', account: '/bin/zsh' }, { home: root, user: 'nobody' })
    expect(system).toBe('/bin/bash')
    const paths = shells.map(({ path }) => path)
    for (const path of ['/bin/bash', '/bin/zsh', '/bin/dash', '/bin/ksh', '/bin/tcsh', '/bin/sh']) expect(paths).toContain(path)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('takes only what can be started', () => {
    const nu = put('.cargo/bin/nu')
    put('.cargo/bin/fish', 0o644)
    mkdirSync(join(root, '.cargo/bin/elvish'))
    symlinkSync(join(root, 'gone'), join(root, '.cargo/bin/xonsh'))
    const own = put('own shell')
    const { shells } = listShells({ env: {}, chosen: own, account: null }, { home: root, user: 'nobody' })
    expect(shells.map(({ path }) => path).filter((path) => path.startsWith(root)).sort()).toEqual([nu, own].sort())
  })

  it('says what the system has even when another shell is chosen, and does so when that one is gone', () => {
    const { system, shells } = listShells({ env: {}, chosen: '/gone/fish', account: '/bin/ksh' }, { home: root, user: 'nobody' })
    expect(system).toBe('/bin/ksh')
    expect(shells.map(({ path }) => path)).not.toContain('/gone/fish')
  })
})

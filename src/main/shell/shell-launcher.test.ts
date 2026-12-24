import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createShellLauncher } from './shell-launcher'

describe('createShellLauncher', () => {
  const home = mkdtempSync(join(tmpdir(), 'retro-term-home-'))
  afterAll(() => {
    rmSync(home, { recursive: true })
  })

  const launcher = (env: NodeJS.ProcessEnv) =>
    createShellLauncher({ env, home, accountShell: '/bin/bash', version: '1.0.0', lang: 'en_US.UTF-8', integration: null })

  it('SHELL-01 starts the shell of the user as a login shell in the home directory', () => {
    const launch = launcher({ SHELL: '/bin/zsh', PATH: '/usr/bin' })()
    expect(launch).toMatchObject({ file: '/bin/zsh', args: ['-l'], cwd: home, name: 'zsh', integrated: false })
    expect(launch.env).toMatchObject({ SHELL: '/bin/zsh', PATH: '/usr/bin', TERM: 'xterm-256color' })
  })

  it('SHELL-01 falls through missing shells to the one of the account', () => {
    expect(launcher({ RETRO_TERM_SHELL: '/gone', SHELL: '/gone/too' })()).toMatchObject({ file: '/bin/bash', name: 'bash' })
  })

  it('starts in the root directory when the home directory is missing, because a shell cannot start in it', () => {
    const launch = createShellLauncher({ env: {}, home: '/gone', accountShell: null, version: '1', lang: 'x', integration: null })()
    expect(launch.cwd).toBe('/')
  })
})

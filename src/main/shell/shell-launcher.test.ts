import { chmodSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { LaunchRequest } from './shell-launch'
import { createShellLauncher } from './shell-launcher'

const REQUEST: LaunchRequest = { id: 'one', cwd: null, shell: null }

describe('createShellLauncher', () => {
  const home = mkdtempSync(join(tmpdir(), 'retro-term-home-'))
  afterAll(() => {
    rmSync(home, { recursive: true })
  })

  const OPTIONS = { accountShell: '/bin/bash', chosenShell: () => '', version: '1.0.0', lang: 'en_US.UTF-8', integration: null }
  const launcher = (env: NodeJS.ProcessEnv) => createShellLauncher({ ...OPTIONS, env, home })

  it('SHELL-01 starts the shell of the user as a login shell in the home directory', () => {
    const launch = launcher({ SHELL: '/bin/zsh', PATH: '/usr/bin' })(REQUEST)
    expect(launch).toMatchObject({ file: '/bin/zsh', args: ['-l'], cwd: home, name: 'zsh', integrated: false })
    expect(launch.env).toMatchObject({ SHELL: '/bin/zsh', PATH: '/usr/bin', TERM: 'xterm-256color' })
  })

  it('SHELL-01 falls through missing shells to the one of the account', () => {
    expect(launcher({ RETRO_TERM_SHELL: '/gone', SHELL: '/gone/too' })(REQUEST)).toMatchObject({ file: '/bin/bash', name: 'bash' })
  })

  it('SHELL-10 starts the shell that the settings name at that moment, else the next choice', () => {
    let chosen = '/bin/ksh'
    const launch = createShellLauncher({ ...OPTIONS, env: { SHELL: '/bin/zsh' }, home, chosenShell: () => chosen })
    expect(launch(REQUEST)).toMatchObject({ file: '/bin/ksh', name: 'ksh', env: { SHELL: '/bin/ksh' } })
    chosen = '/gone/fish'
    expect(launch(REQUEST).file).toBe('/bin/zsh')
    chosen = ''
    expect(launch(REQUEST).file).toBe('/bin/zsh')
  })

  it('APP-17 starts the shell a channel had before the restart, else the next choice', () => {
    const launch = createShellLauncher({ ...OPTIONS, env: { SHELL: '/bin/zsh' }, home, chosenShell: () => '/bin/ksh' })
    expect(launch({ ...REQUEST, shell: '/bin/bash' })).toMatchObject({ file: '/bin/bash', name: 'bash', env: { SHELL: '/bin/bash' } })
    expect(launch({ ...REQUEST, shell: '/gone/fish' }).file).toBe('/bin/ksh')
  })

  it('SHELL-02 API-02 adds what belongs to the session, but passes nothing of the kind on', () => {
    const env = { SHELL: '/bin/zsh', RETRO_TERM_SOCKET: 'of the outer one', RETRO_TERM_TOKEN: 'of the outer one' }
    expect(Object.keys(launcher(env)(REQUEST).env).filter((name) => name.startsWith('RETRO_TERM_'))).toEqual([])
    const launch = createShellLauncher({ ...OPTIONS, env, home, extraEnv: (id) => ({ RETRO_TERM_TOKEN: `token of ${id}` }) })
    expect(launch(REQUEST).env).toMatchObject({ RETRO_TERM_TOKEN: 'token of one', SHELL: '/bin/zsh' })
    expect(launch({ ...REQUEST, id: 'two' }).env.RETRO_TERM_TOKEN).toBe('token of two')
    expect('RETRO_TERM_SOCKET' in launch(REQUEST).env).toBe(false)
  })

  it('SHELL-09 starts in the folder it is asked for, if there is one', () => {
    expect(launcher({})({ ...REQUEST, cwd: '/usr' }).cwd).toBe('/usr')
    expect(launcher({})({ ...REQUEST, cwd: '/gone' }).cwd).toBe(home)
  })

  it('SHELL-09 starts at home when it cannot look into the folder, or cannot enter it', () => {
    const closed = join(home, 'closed')
    mkdirSync(join(closed, 'inside'), { recursive: true })
    chmodSync(closed, 0)
    try {
      for (const cwd of [closed, join(closed, 'inside'), `/${'x'.repeat(300)}`, '/etc/hosts', '/etc/hosts/x', '/nul\0']) {
        expect(launcher({})({ ...REQUEST, cwd }).cwd, cwd).toBe(home)
      }
    } finally {
      chmodSync(closed, 0o700)
    }
  })

  it('starts in the root directory when the home directory is missing, because a shell cannot start in it', () => {
    const launch = createShellLauncher({ ...OPTIONS, env: {}, home: '/gone' })(REQUEST)
    expect(launch.cwd).toBe('/')
  })
})

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { installShellIntegration } from './install'
import { integrateShell } from './integrate-shell'
import { FixtureHome, LiveShell } from './live-shell'

const PROMPT = 'ready> '
const PLAIN = ['/bin/sh', '/bin/dash', '/bin/ksh', '/bin/csh', '/bin/tcsh']
const installedAs = (name: string): string | undefined => ['/opt/homebrew/bin', '/usr/local/bin'].map((dir) => join(dir, name)).find(existsSync)
const FISH = installedAs('fish')
const NUSHELL = installedAs('nu')

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const PICTURE = `\u001b]1337;File=inline=1;size=${PNG.length}:${PNG.toString('base64')}\u0007`

describe('SHELL-12 shells other than zsh and bash', () => {
  const dir = mkdtempSync(join(tmpdir(), "retro-term it's shell integration "))
  const installed = installShellIntegration(dir)
  const homes: FixtureHome[] = []
  const shells: LiveShell[] = []

  afterEach(() => {
    for (const shell of shells.splice(0)) shell.kill()
    for (const home of homes.splice(0)) home.remove()
  })
  afterAll(() => {
    rmSync(dir, { recursive: true })
  })

  async function start(path: string, files: Record<string, string>): Promise<{ shell: LiveShell; home: string }> {
    const home = new FixtureHome(files)
    homes.push(home)
    writeFileSync(join(home.path, 'dot.png'), PNG)
    const env = { HOME: home.path, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8', USER: 'tester', ENV: '' }
    const shell = new LiveShell({ file: path, cwd: home.path, name: basename(path), ...integrateShell(path, env, installed) })
    shells.push(shell)
    await shell.waitFor(PROMPT)
    return { shell, home: home.path }
  }

  it.each(PLAIN)('%s starts plain as a login shell, runs a command and ends cleanly', async (path) => {
    const { shell } = await start(path, { '.profile': `PS1='${PROMPT}'\nFROM=profile\n`, '.login': `set prompt='${PROMPT}'\nset FROM=login\n` })
    await shell.run('echo "from the $FROM"', PROMPT)
    expect(shell.output).toMatch(/^from the (profile|login)\r$/m)
    expect(shell.marks).toEqual([])
    expect(shell.folders).toEqual([])
    shell.type('exit\r')
    expect(await shell.exitCode).toBe(0)
  })

  it('SHELL-11 whatever its language, a shell can have our commands run', async () => {
    const { shell } = await start('/bin/dash', { '.profile': `PS1='${PROMPT}'\nBASH_ENV=$HOME/broken; export BASH_ENV\n`, broken: 'exit 9\n' })
    const script = join(dirname(installed?.fishInit ?? ''), 'commands.sh')
    await shell.run(`/bin/bash -p "${script}" imgcat dot.png`, PROMPT)
    expect(shell.output).toContain(PICTURE)
    await shell.run(`/bin/bash -p "${script}" imgcat 'no such'\\ file; echo "code:$?"`, PROMPT)
    expect(shell.output).toContain('imgcat: no such file: no such file')
    expect(shell.output).toContain('code:1')
  })

  const reports = async (shell: LiveShell, home: string): Promise<void> => {
    await shell.run('false', PROMPT)
    await shell.run('true', PROMPT)
    await shell.run('mkdir "two words"', PROMPT)
    await shell.run('cd "two words"', PROMPT)
    const kinds = shell.marks.filter((mark) => /^[CD]/.test(mark)).map((mark) => mark.replace(/^C.*/, 'C'))
    expect(kinds).toEqual(['C', 'D;1', 'C', 'D;0', 'C', 'D;0', 'C', 'D;0'])
    expect(shell.folders.at(-1)).toMatch(new RegExp(`^file://[^/]*${home}/two%20words$`))
  }

  it.skipIf(FISH === undefined)('fish reports commands and the working directory, and has imgcat', async () => {
    const { shell, home } = await start(FISH ?? '', { '.config/fish/config.fish': `function fish_prompt; echo -n '${PROMPT}'; end\nset -g fish_greeting\n` })
    await reports(shell, home)
    await shell.run('imgcat ../dot.png', PROMPT)
    expect(shell.output).toContain(PICTURE)
  })

  it.skipIf(NUSHELL === undefined)('nushell reports commands and the working directory', async () => {
    const config = `$env.PROMPT_COMMAND = {|| '' }\n$env.PROMPT_COMMAND_RIGHT = {|| '' }\n$env.PROMPT_INDICATOR = '${PROMPT}'\n$env.config.show_banner = false\n`
    const { shell, home } = await start(NUSHELL ?? '', { 'Library/Application Support/nushell/config.nu': config, 'Library/Application Support/nushell/env.nu': '' })
    await reports(shell, home)
  })
})

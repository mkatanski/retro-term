import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { installShellIntegration } from './install'
import { integrateShell } from './integrate-shell'
import { FixtureHome, LiveShell } from './live-shell'

const PROMPT = 'ready> '
const PLAIN = ['/bin/sh', '/bin/dash', '/bin/ksh', '/bin/csh', '/bin/tcsh']
const FOLDERS = ['/opt/homebrew/bin', '/usr/local/bin', ...(process.env.PATH ?? '').split(':').filter(isAbsolute)]
const installedAs = (name: string): string | undefined => FOLDERS.map((dir) => join(dir, name)).find(existsSync)
const FISH = installedAs('fish')
const NUSHELL = installedAs('nu')
const ELVISH = installedAs('elvish')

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

  async function start(path: string, files: Record<string, string>, prompt = PROMPT): Promise<{ shell: LiveShell; home: string }> {
    const home = new FixtureHome(files)
    homes.push(home)
    writeFileSync(join(home.path, 'dot.png'), PNG)
    const env = { HOME: home.path, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8', USER: 'tester', ENV: '', TMPDIR: home.path }
    const shell = new LiveShell({ file: path, cwd: home.path, name: basename(path), ...integrateShell(path, env, installed) })
    shells.push(shell)
    await shell.waitFor(prompt)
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

  describe.skipIf(ELVISH === undefined)('SHELL-13 elvish', () => {
    const RC = '.config/elvish/rc.elv'
    const SETTINGS = `set edit:prompt = { print '${PROMPT}' }\nset edit:rprompt = { nop }\n`
    const startElvish = (rc: string, files: Record<string, string> = {}): ReturnType<typeof start> => start(ELVISH ?? '', { [RC]: SETTINGS + rc, ...files })
    const codes = (shell: LiveShell): string[] => shell.marks.filter((mark) => mark.startsWith('D'))

    it('reports commands and the working directory, and has imgcat', async () => {
      const { shell, home } = await startElvish('')
      await reports(shell, home)
      await shell.run('imgcat ../dot.png', PROMPT)
      expect(shell.output).toContain(PICTURE)
      await shell.run('mkdir "zażółć 100%"', PROMPT)
      await shell.run('cd "zażółć 100%"', PROMPT)
      expect(shell.folders.at(-1)).toBe(`file://${home}/two%20words/za%C5%BC%C3%B3%C5%82%C4%87%20100%25`)
    })

    it('gives the exit code of a program, or 1 for an error of its own', async () => {
      const { shell } = await startElvish('')
      for (const line of ["sh -c 'exit 3'", "sh -c 'kill -9 $$'", 'nosuchcommand', '}', '', 'fail x', 'nop']) await shell.run(line, PROMPT)
      expect(codes(shell)).toEqual(['D;3', 'D;137', 'D;1', 'D;1', 'D;1', 'D;0'])
      // Its own sleep, and not before elvish listens to Ctrl+C.
      shell.type('echo at-(+ 40 2); sleep 60\r')
      await shell.waitFor('at-42')
      shell.type('\u0003')
      await shell.until(() => codes(shell).at(-1) === 'D;130', 'exit code of Ctrl+C')
    })

    it('leaves the configuration of the user as it is, with its modules, functions and hooks', async () => {
      const rc = `use str
use ./beside
echo 'printed by the user'
var greeting = hi
fn hello {|name| echo $greeting' '$name' and '$beside:who }
fn imgcat {|@any| echo 'imgcat of the user' }
set edit:after-command = [{|_| print 'hook of the user;' }]
`
      const { shell } = await startElvish(rc, { '.config/elvish/beside.elv': 'var who = Eve\n' })
      expect(shell.output).toContain('printed by the user')
      await shell.run('hello Adam', PROMPT)
      expect(shell.output).toContain('hi Adam and Eve')
      await shell.run('imgcat', PROMPT)
      expect(shell.output).toContain('imgcat of the user')
      await shell.run('echo (str:to-upper $greeting)', PROMPT)
      expect(shell.output).toContain('\u0007HI\r\n')
      expect(shell.output.split('hook of the user;')).toHaveLength(5)
      expect(codes(shell)).toEqual(['D;0', 'D;0', 'D;0'])
    })

    it('starts plain and says why when the configuration has an error, and well when there is none', async () => {
      const { shell } = await startElvish("fn before { echo defined }\nfail 'broken by the user'\n")
      expect(shell.output).toContain('broken by the user')
      await shell.run('before', PROMPT)
      expect(shell.output).toMatch(/^defined\r$/m)

      const { shell: bare } = await start(ELVISH ?? '', {}, '> ')
      await bare.run("sh -c 'exit 4'", '> ')
      await bare.until(() => codes(bare).includes('D;4'), 'exit code')
    })
  })
})

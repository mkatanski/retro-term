import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { shellKind } from '../shell/find-shell'
import { installShellIntegration } from './install'
import { integrateShell } from './integrate-shell'
import { FixtureHome, LiveShell } from './live-shell'

const PROMPT = 'ready> '
/** zsh, the bash of macOS from 2007, and a current one where Homebrew has it. */
const SHELLS = ['/bin/zsh', '/bin/bash', '/opt/homebrew/bin/bash', '/usr/local/bin/bash'].filter(existsSync)

/** Every byte that is not plainly harmless in an address, in hexadecimal. */
const addressOf = (path: string): string =>
  `file://${[...Buffer.from(path)].map((byte) => {
    const char = String.fromCharCode(byte)
    return /[A-Za-z0-9/._~-]/.test(char) ? char : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`
  }).join('')}`

describe.each(SHELLS)('SHELL-11 the integration of %s', (path) => {
  const isZsh = shellKind(path) === 'zsh'
  const dir = mkdtempSync(join(tmpdir(), 'retro-term shell integration '))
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

  async function start(config = ''): Promise<{ shell: LiveShell; home: string }> {
    const setPrompt = isZsh ? `PROMPT='${PROMPT}'\n` : `PS1='${PROMPT}'\n`
    const home = new FixtureHome({ [isZsh ? '.zshrc' : '.bash_profile']: `${setPrompt}${config}` })
    homes.push(home)
    const env = { HOME: home.path, PATH: '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8', USER: 'tester' }
    const shell = new LiveShell({ file: path, cwd: home.path, name: shellKind(path), ...integrateShell(path, env, installed) })
    shells.push(shell)
    await shell.waitFor(PROMPT)
    return { shell, home: home.path }
  }

  /** The mark for the end of the prompt cannot be had from bash. */
  const marksOf = (shell: LiveShell): string[] => shell.marks.filter((mark) => mark !== 'B')

  it('SHELL-05 marks prompts and commands and gives each exit code', async () => {
    const { shell } = await start()
    for (const line of ['false', 'true', '', '(exit 3)', 'false | true', 'nosuchcommand']) await shell.run(line, PROMPT)
    expect(marksOf(shell)).toEqual(['A', 'C', 'D;1', 'A', 'C', 'D;0', 'A', 'A', 'C', 'D;3', 'A', 'C', 'D;0', 'A', 'C', 'D;127', 'A'])
  })

  describe('SHELL-09 tells the working directory', () => {
    it('with every prompt, before the mark of the prompt', async () => {
      const { shell, home } = await start()
      await shell.run('cd /tmp', PROMPT)
      await shell.run('true', PROMPT)
      await shell.run('', PROMPT)
      expect(shell.folders).toEqual([addressOf(home), 'file:///tmp', 'file:///tmp', 'file:///tmp'])
      expect(shell.output).toContain('\u001b]7;file:///tmp\u0007\u001b]133;A\u0007')
    })

    it.each(['two words', '100% sure', 'x;y&z', 'zażółć gęślą', 'emoji 😀', `it's "quoted" \\ $HOME \`x\``, '*[a-z]?#', 'line\nbreak\ttab', 'bell\u0007\u001b]0;x'])('%j', async (name) => {
      const { shell, home } = await start()
      const folder = join(home, name, 'inner')
      mkdirSync(folder, { recursive: true })
      homes[0]?.write('target', folder)
      await shell.run('cd "$(cat ~/target)"', PROMPT)
      expect(shell.folders.at(-1)).toBe(addressOf(folder))
      expect(decodeURIComponent(new URL(shell.folders.at(-1) ?? '').pathname)).toBe(folder)
    })

    it('without starting a process for it', async () => {
      const { shell, home } = await start('mkdir "ą b"\n')
      // From here on nothing can be started any more.
      await shell.run('ulimit -u 1', PROMPT)
      await shell.run('cd *b', PROMPT)
      expect(shell.folders.at(-1)).toBe(addressOf(`${home}/ą b`))
      expect(shell.marks).toContain('D;0')
      expect(shell.output).not.toMatch(/fork|unavailable/)
      shell.type('/bin/ls\r')
      await shell.waitFor('fork')
    })

    it('and leaves the language of the shell as it is', async () => {
      const { shell } = await start('mkdir "ą"\n')
      await shell.run('cd ą', PROMPT)
      await shell.run('word=ąęć; echo "letters:${#word}:${LC_ALL-unset}:$LANG"', PROMPT)
      expect(shell.output).toContain('letters:3:unset:en_US.UTF-8')
    })
  })

  it('SHELL-11 works with strict and unusual settings of the user', async () => {
    const strict = ['set -u', 'set -e', 'set -o noclobber', "IFS='1i=;/'", "alias printf='echo broken'", "alias local='echo broken'", 'function printf { echo broken; }', '']
    const { shell } = await start(strict.join('\n'))
    await shell.run('cd /private/tmp', PROMPT)
    await shell.run('! true', PROMPT)
    await shell.run('false || true', PROMPT)
    expect(shell.folders.slice(-3)).toEqual(['file:///private/tmp', 'file:///private/tmp', 'file:///private/tmp'])
    expect(marksOf(shell)).toEqual(['A', 'C', 'D;0', 'A', 'C', 'D;1', 'A', 'C', 'D;0', 'A'])
    expect(shell.output).not.toMatch(/broken\r|_retro_term|unbound|not set/)
  })

  it('SHELL-11 leaves the prompt and the hooks of the user as they are', async () => {
    const config = isZsh
      ? 'precmd() { seen="$seen$?" }\npreexec() { :; }\n'
      : `PROMPT_COMMAND='seen="$seen$?"'\ntrap 'traps=1' DEBUG\n`
    const { shell } = await start(config)
    await shell.run('false', PROMPT)
    await shell.run('true', PROMPT)
    await shell.run(`echo "seen:$seen:${isZsh ? '$PROMPT' : '$PS1$traps'}:"`, PROMPT)
    expect(shell.output).toContain(`seen:010:${PROMPT}${isZsh ? '' : '1'}:`)
    expect(marksOf(shell).slice(0, 6)).toEqual(['A', 'C', 'D;1', 'A', 'C', 'D;0'])
  })

  it('IMG-06 brings imgcat and leaves nothing else that is easily run by mistake', async () => {
    const { shell } = await start()
    await shell.run('imgcat --help', PROMPT)
    expect(shell.output).toContain('usage: imgcat file ...')
    await shell.run('echo "left:${_retro_term_commands-nothing}"', PROMPT)
    expect(shell.output).toContain('left:nothing')
    await shell.run('type _retro_term_name_commands', PROMPT)
    expect(marksOf(shell).at(-2)).toBe('D;1')
  })
})

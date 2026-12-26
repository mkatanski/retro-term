import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import type { ShellLaunch } from '../shell/shell-launch'
import { installShellIntegration, type ShellIntegration } from './install'
import { integrateShell } from './integrate-shell'
import { FixtureHome, LiveShell } from './live-shell'

const PROMPT = 'ready> '
const COMMON_ENV = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8', TERM_PROGRAM: 'retro-term', USER: 'tester' }

const startupFiles = (dir = ''): Record<string, string> => ({
  [`${dir}.zprofile`]: 'ORDER+=" zprofile"\nexport FROM_PROFILE=1\n',
  [`${dir}.zshrc`]: [
    'ORDER+=" zshrc"',
    `PROMPT='${PROMPT}'`,
    "alias hello='echo hello from the alias'",
    'setopt extended_glob',
    'precmd() { PRECMD_STATUS=$? }',
    'extra_precmd() { EXTRA_PRECMD=1 }',
    'precmd_functions+=(extra_precmd)',
    'preexec() { LAST_COMMAND=$1 }',
    '',
  ].join('\n'),
  [`${dir}.zlogin`]: 'ORDER+=" zlogin"\n',
})

/** Everything a user could notice, written to a file so that the echo of the line editor does not matter. */
const DUMP = [
  'print -r -- "order:$ORDER"',
  'print -r -- "prompt:$PROMPT"',
  'print -r -- "history:$HISTFILE"',
  'print -r -- "zdotdir:${ZDOTDIR-unset} ${(t)ZDOTDIR}"',
  'print -r -- "child:$(/bin/zsh -c \'print -r -- ${ZDOTDIR-unset}\')"',
  'print -r -- "hooks:$PRECMD_STATUS $EXTRA_PRECMD $LAST_COMMAND"',
  'alias',
  'setopt',
  'env | sort',
].join('; ')

describe('zsh integration', () => {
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

  function createHome(files: Record<string, string>): FixtureHome {
    const home = new FixtureHome(files)
    homes.push(home)
    return home
  }

  async function start(home: FixtureHome, integration: ShellIntegration | null, extraEnv: Record<string, string> = {}): Promise<LiveShell> {
    const env = { ...COMMON_ENV, HOME: home.path, ...extraEnv }
    const launch: ShellLaunch = { file: '/bin/zsh', cwd: home.path, name: 'zsh', ...integrateShell('/bin/zsh', env, integration) }
    const shell = new LiveShell(launch)
    shells.push(shell)
    await shell.waitFor(PROMPT)
    return shell
  }

  async function dump(home: FixtureHome, integration: ShellIntegration | null, extraEnv: Record<string, string> = {}): Promise<string> {
    const shell = await start(home, integration, extraEnv)
    await shell.run('false', PROMPT)
    shell.type(`{ ${DUMP} } > $HOME/state; exit\r`)
    await shell.exitCode
    return readFileSync(join(home.path, 'state'), 'utf8')
  }

  describe('SHELL-03 leaves the shell as plain zsh would be', () => {
    it('for an ordinary home', async () => {
      const home = createHome({ '.zshenv': 'ORDER=zshenv\n', ...startupFiles() })
      const state = await dump(home, installed)
      expect(state).toContain('order:zshenv zprofile zshrc zlogin\n')
      expect(state).toContain(`prompt:${PROMPT}\n`)
      expect(state).toContain(`history:${home.path}/.zsh_history\n`)
      expect(state).toContain('zdotdir:unset \n')
      expect(state).toContain('child:unset\n')
      expect(state).toContain('hooks:1 1 ')
      expect(state).toContain("hello='echo hello from the alias'\n")
      expect(state).not.toContain('RETRO_TERM')
      expect(state).toBe(await dump(home, null))
    })

    it('for a home whose .zshenv moves ZDOTDIR', async () => {
      const home = createHome({ '.zshenv': 'ORDER=zshenv\nZDOTDIR=$HOME/.config/zsh\n', ...startupFiles('.config/zsh/') })
      const state = await dump(home, installed)
      expect(state).toContain('order:zshenv zprofile zshrc zlogin\n')
      expect(state).toContain(`history:${home.path}/.config/zsh/.zsh_history\n`)
      expect(state).toContain(`zdotdir:${home.path}/.config/zsh scalar\n`)
      expect(state).toBe(await dump(home, null))
    })

    it('for a ZDOTDIR that comes from the environment, spaces included', async () => {
      const home = createHome({ 'my zsh/.zshenv': 'ORDER=zshenv\n', ...startupFiles('my zsh/') })
      const env = { ZDOTDIR: `${home.path}/my zsh` }
      const state = await dump(home, installed, env)
      expect(state).toContain('order:zshenv zprofile zshrc zlogin\n')
      expect(state).toContain(`zdotdir:${home.path}/my zsh scalar-export\n`)
      expect(state).toBe(await dump(home, null, env))
    })

    it('for a home without a .zshenv', async () => {
      const home = createHome(startupFiles())
      const state = await dump(home, installed)
      expect(state).toContain('order: zprofile zshrc zlogin\n')
      expect(state).toBe(await dump(home, null))
    })
  })

  describe('SHELL-05 reports commands with OSC 133', () => {
    it('gives the exit code of each command', async () => {
      const shell = await start(createHome(startupFiles()), installed)
      await shell.run('false', PROMPT)
      await shell.run('true', PROMPT)
      await shell.run('(exit 3)', PROMPT)
      await shell.until(() => shell.marks.at(-1) === 'B', 'mark B')
      expect(shell.marks).toEqual(['A', 'B', 'C', 'D;1', 'A', 'B', 'C', 'D;0', 'A', 'B', 'C', 'D;3', 'A', 'B'])
    })

    it('puts the marks around prompt and output', async () => {
      const shell = await start(createHome(startupFiles()), installed)
      await shell.run('echo out""put', PROMPT)
      await shell.until(() => shell.marks.at(-1) === 'B', 'mark B')
      // The line editor may already have switched on bracketed paste after the last mark.
      expect(shell.transcript).toMatch(/<C>output\r\n[^<]*<D;0>[^<]*<A>[^<]*ready> [^<]*<B>[^<]*$/)
    })

    it('reports nothing for an empty line or Ctrl+C at the prompt', async () => {
      const shell = await start(createHome(startupFiles()), installed)
      await shell.run('false', PROMPT)
      const before = shell.marks.filter((mark) => /^[CD]/.test(mark))
      await shell.run('', PROMPT)
      const length = shell.output.length
      shell.type('abc\u0003')
      await shell.waitFor(PROMPT, length + 1)
      await shell.run('', PROMPT)
      expect(shell.marks.filter((mark) => /^[CD]/.test(mark))).toEqual(before)
    })

    it('survives a .zshrc that replaces all precmd hooks', async () => {
      const home = createHome({ '.zshrc': `PROMPT='${PROMPT}'\nmine() { :; }\nprecmd_functions=(mine)\n` })
      const shell = await start(home, installed)
      await shell.run('true', PROMPT)
      await shell.run('false', PROMPT)
      expect(shell.marks.filter((mark) => /^[CD]/.test(mark))).toEqual(['C', 'D;0', 'C', 'D;1'])
    })

    it('keeps a zle-line-init widget of the user', async () => {
      const home = createHome({ '.zshrc': `PROMPT='${PROMPT}'\nzle-line-init() { print -n '<my-widget>' }\nzle -N zle-line-init\n` })
      const shell = await start(home, installed)
      await shell.waitFor('<my-widget>')
      await shell.until(() => shell.marks.at(-1) === 'B', 'mark B')
    })

    it('works with options and aliases that change how zsh reads code', async () => {
      const home = createHome({
        '.zshenv': "alias -g print=broken\nalias builtin=broken\nsetopt ksh_arrays sh_word_split warn_create_global no_unset\n",
        '.zshrc': `PROMPT='${PROMPT}'\n`,
      })
      const shell = await start(home, installed)
      await shell.run('false', PROMPT)
      await shell.until(() => shell.marks.at(-1) === 'B', 'mark B')
      expect(shell.marks).toEqual(['A', 'B', 'C', 'D;1', 'A', 'B'])
      expect(shell.output).not.toMatch(/_retro_term|not found|parameter not set/)
    })
  })

  describe('INPUT-16 lets a click move the cursor', () => {
    const move = (steps: number): string => `\u001b[1337;${steps < 0 ? 0 : 1};${Math.abs(steps)}~`
    /** The line that was typed, changed by the keys and run. */
    const typed = async (keys: readonly string[], zshrc = ''): Promise<string> => {
      const shell = await start(createHome({ '.zshrc': `PROMPT='${PROMPT}'\npreexec() { print -r -- "ran<$1>" }\n${zshrc}` }), installed)
      await shell.until(() => shell.options('B').length === 1, 'mark B')
      expect(shell.options('B')).toEqual(['retro_term_move=1'])
      for (const key of keys) {
        shell.type(key)
        await new Promise((resolve) => { setTimeout(resolve, 60) })
      }
      shell.type('\r')
      await shell.waitFor('ran<')
      await shell.waitFor('>', shell.output.indexOf('ran<'))
      return /ran<([^>]*)>/.exec(shell.output)?.[1] ?? ''
    }

    it('by characters, and never out of the command', async () => {
      expect(await typed([': zażółć 👍 two', move(-4), 'X'])).toBe(': zażółć 👍X two')
      expect(await typed([': one', move(-99), ':', move(99), 'X'])).toBe(':: oneX')
    })

    it.each([['emacs', 'bindkey -e'], ['vi', 'bindkey -v'], ['a keymap of the user', 'bindkey -N mine emacs; bindkey -A mine main']])('with the keys of %s', async (_, keys) => {
      expect(await typed([': one two', move(-4), 'X'], keys)).toBe(': oneX two')
    })

    it('INPUT-17 and leaves alone what a plugin suggests behind the command', async () => {
      const plugin = [
        "suggest() { POSTDISPLAY=' suggested' }",
        'zle -N zle-line-pre-redraw suggest',
        'accept() { BUFFER+=$POSTDISPLAY; zle .forward-char }',
        'zle -N forward-char accept',
      ].join('\n')
      expect(await typed([': one', move(-2), move(8), 'X'], plugin)).toBe(': oneX')
    })

    it('and what is no number does nothing', async () => {
      expect(await typed([': one', '\u001b[1337;;~', '\u001b[1337;1~', 'X'])).toBe(': oneX')
    })
  })
})

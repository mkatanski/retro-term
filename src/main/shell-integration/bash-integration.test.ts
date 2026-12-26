import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import type { ShellLaunch } from '../shell/shell-launch'
import { installShellIntegration, type ShellIntegration } from './install'
import { integrateShell } from './integrate-shell'
import { FixtureHome, LiveShell } from './live-shell'

const PROMPT = 'ready> '
const COMMON_ENV = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8', TERM_PROGRAM: 'retro-term', USER: 'tester' }

const BASHRC = [
  'ORDER+=" bashrc"',
  `PS1='${PROMPT}'`,
  "alias hello='echo hello from the alias'",
  'shopt -s extglob',
  'remember_status() { PROMPT_STATUS=$?; return $PROMPT_STATUS; }',
  "PROMPT_COMMAND='remember_status; PROMPT_COMMAND_RAN=$?; '",
  '',
].join('\n')

const DUMP = [
  'echo "order:$ORDER"',
  'echo "prompt:$PS1"',
  'echo "history:$HISTFILE"',
  'echo "zero:$0"',
  'echo "hooks:$PROMPT_STATUS $PROMPT_COMMAND_RAN"',
  'alias',
  'set -o',
  'shopt | grep -v login_shell',
  'env | sort | grep -v ^_=',
].join('; ')

/** The bash that comes with macOS is from 2007; Homebrew's is current. */
const BASHES = ['/bin/bash', '/opt/homebrew/bin/bash', '/usr/local/bin/bash'].filter(existsSync)

describe.each(BASHES)('bash integration of %s', (bash) => {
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

  async function start(home: FixtureHome, integration: ShellIntegration | null): Promise<LiveShell> {
    const env = { ...COMMON_ENV, HOME: home.path }
    const launch: ShellLaunch = { file: bash, cwd: home.path, name: 'bash', ...integrateShell(bash, env, integration) }
    const shell = new LiveShell(launch)
    shells.push(shell)
    await shell.waitFor(PROMPT)
    return shell
  }

  async function dump(home: FixtureHome, integration: ShellIntegration | null): Promise<string> {
    const shell = await start(home, integration)
    await shell.run('false', PROMPT)
    shell.type(`{ ${DUMP}; } > $HOME/state; exit\r`)
    await shell.exitCode
    return readFileSync(join(home.path, 'state'), 'utf8')
  }

  const commandMarks = (shell: LiveShell): string[] => shell.marks.filter((mark) => /^[CD]/.test(mark))

  describe('SHELL-04 leaves the shell as a plain login bash would be', () => {
    it('reads .bash_profile and none of its alternatives', async () => {
      const home = createHome({
        '.bash_profile': 'ORDER=bash_profile\nexport FROM_PROFILE=1\n. ~/.bashrc\n',
        '.bash_login': 'ORDER+=" bash_login"\n',
        '.profile': 'ORDER+=" profile"\n',
        '.bashrc': BASHRC,
      })
      const state = await dump(home, installed)
      expect(state).toContain('order:bash_profile bashrc\n')
      expect(state).toContain(`prompt:${PROMPT}\n`)
      expect(state).toContain(`history:${home.path}/.bash_history\n`)
      expect(state).toContain('hooks:1 1\n')
      expect(state).toContain("alias hello='echo hello from the alias'\n")
      expect(state).not.toContain('RETRO_TERM')
      expect(state).toBe(await dump(home, null))
    })

    it.each(['.bash_login', '.profile'])('reads %s when nothing comes before it', async (file) => {
      const home = createHome({ '.profile': 'ORDER+=" profile"\n', [file]: `ORDER+=" ${file}"\n${BASHRC}`, '.bashrc': 'ORDER+=" never"\n' })
      const state = await dump(home, installed)
      expect(state).toContain(`order: ${file} bashrc\n`)
      expect(state).toBe(await dump(home, null))
    })
  })

  /** Under load the bash of macOS complains now and then about a race of its own, integrated or not. */
  const withoutMarks = (shell: LiveShell): string => shell.transcript.replaceAll(/<[A-D][^>]*>|bash: child setpgid [^\n]*\n/g, '')

  /** Types the lines into an integrated and a plain shell and returns what each printed, without the marks. */
  async function compare(profile: string, lines: readonly string[]): Promise<{ integrated: string; plain: string }> {
    const outputOf = async (integration: ShellIntegration | null): Promise<string> => {
      const home = createHome({ '.bash_profile': `PS1='${PROMPT}'\n${profile}` })
      const shell = await start(home, integration)
      for (const line of lines) await shell.run(line, PROMPT)
      return withoutMarks(shell).replaceAll(home.path, '~')
    }
    return { integrated: await outputOf(installed), plain: await outputOf(null) }
  }

  describe('SHELL-04 leaves what is typed at the prompt as it is', () => {
    it.each([
      ['$_ within a line', '', ['mkdir -p aa/bb && cd $_', 'echo "in:${PWD##*/}"'], 'in:bb'],
      ['$_ from the line before', '', ['mkdir -p aa/bb', 'cd $_', 'echo "in:${PWD##*/}"'], 'in:bb'],
      ['PIPESTATUS within a line', '', ['false | true | false; echo "was:${PIPESTATUS[*]}"'], 'was:1 0 1'],
      ['PIPESTATUS from the line before', '', ['false | (exit 3) | true', 'echo "was:${PIPESTATUS[*]}"'], 'was:1 3 0'],
      ['the exit code from the line before', '', ['(exit 3)', 'echo "was:$?"'], 'was:3'],
      ['set -e and conditions that may fail', 'set -e\n', ['[[ -f nope ]] && echo x', '! true', 'false && true', 'echo still"" here'], 'still here'],
      ['what PROMPT_COMMAND sees under set -e', "set -e\nPROMPT_COMMAND='SEEN=$?'\n", ['! true', 'echo "saw:$SEEN"'], 'saw:1'],
      ['an exported PROMPT_COMMAND', "export PROMPT_COMMAND='NOTE=set'\nexport PS1\n", [bash, 'echo "nested:$NOTE:"', 'exit'], 'nested:set:'],
    ])('%s', async (_name, profile, lines, expected) => {
      const { integrated, plain } = await compare(profile, lines)
      expect(integrated).toContain(expected)
      expect(integrated).not.toMatch(/_retro_term.*not found/)
      if (!profile.includes('export PROMPT_COMMAND')) expect(integrated).toBe(plain)
    })

    it('logout reads .bash_logout and ends the shell with the given code', async () => {
      const home = createHome({ '.bash_profile': `PS1='${PROMPT}'\ntrap 'echo "trap:$?"' EXIT\n`, '.bash_logout': 'echo good""bye\nfalse\n' })
      const endOf = async (integration: ShellIntegration | null, line: string): Promise<{ code: number; output: string }> => {
        const shell = await start(home, integration)
        const from = withoutMarks(shell).length
        shell.type(line)
        const code = await shell.exitCode
        // The farewell differs: "exit" here, "logout" or nothing in a login shell.
        return { code, output: withoutMarks(shell).slice(from).replace(/(exit|logout)\r\n/, '') }
      }
      for (const line of ['logout 3\r', 'exit 4\r', '\u0004']) {
        const integrated = await endOf(installed, line)
        expect(integrated.output).toMatch(/goodbye[^]*trap:\d/)
        expect(integrated).toEqual(await endOf(null, line))
      }
    })
  })

  describe('SHELL-05 reports commands with OSC 133', () => {
    it('gives the exit code of each command', async () => {
      const shell = await start(createHome({ '.bash_profile': BASHRC }), installed)
      await shell.run('false', PROMPT)
      await shell.run('true', PROMPT)
      await shell.run('(exit 3)', PROMPT)
      await shell.run('(exit 3)', PROMPT)
      await shell.run('echo one; false | true; echo two | cat', PROMPT)
      expect(shell.marks).toEqual(['A', 'C', 'D;1', 'A', 'C', 'D;0', 'A', 'C', 'D;3', 'A', 'C', 'D;3', 'A', 'C', 'D;0', 'A'])
    })

    it('puts the marks around prompt and output', async () => {
      const shell = await start(createHome({ '.bash_profile': BASHRC }), installed)
      await shell.run('echo out""put', PROMPT)
      // The bash of macOS can only be asked afterwards whether a command has run.
      const expected = bash === '/bin/bash' ? /output\r\n[^<]*<C><D;0>[^<]*<A>[^<]*ready> $/ : /<C>output\r\n[^<]*<D;0>[^<]*<A>[^<]*ready> $/
      expect(shell.transcript).toMatch(expected)
    })

    it('reports nothing for an empty line, a syntax error or Ctrl+C at the prompt', async () => {
      const shell = await start(createHome({ '.bash_profile': BASHRC }), installed)
      await shell.run('false', PROMPT)
      await shell.run('', PROMPT)
      const length = shell.output.length
      shell.type('abc\u0003')
      await shell.waitFor(PROMPT, length + 1)
      await shell.run('', PROMPT)
      await shell.run('if )', PROMPT)
      expect(commandMarks(shell)).toEqual(['C', 'D;1'])
    })

    it('keeps a DEBUG trap of the user and what it sees', async () => {
      const home = createHome({
        '.bash_profile': `${BASHRC}seen() { SEEN="$SEEN<$1:$2>"; }\ntrap 'seen "$?" "$BASH_COMMAND"' DEBUG\n`,
      })
      const shell = await start(home, installed)
      await shell.run('false', PROMPT)
      await shell.run('true it', PROMPT)
      shell.type('echo "$SEEN" > seen; exit\r')
      await shell.exitCode
      const seen = readFileSync(join(home.path, 'seen'), 'utf8')
      expect(seen).toContain(':false>')
      expect(seen).toContain('<1:true it>')
      expect(commandMarks(shell).slice(0, 4)).toEqual(['C', 'D;1', 'C', 'D;0'])
    })

    it('works without a PROMPT_COMMAND of the user and with strict options', async () => {
      const shell = await start(createHome({ '.bash_profile': `PS1='${PROMPT}'\nset -u\nset -o noclobber\n` }), installed)
      await shell.run('false', PROMPT)
      expect(shell.marks).toEqual(['A', 'C', 'D;1', 'A'])
      expect(shell.output).not.toMatch(/_retro_term|unbound|cannot overwrite/)
    })

    it('leaves command tracing as the user set it', async () => {
      const shell = await start(createHome({ '.bash_profile': `PS1='${PROMPT}'\n` }), installed)
      await shell.run('case $- in *x*) echo on;; *) echo o""ff;; esac', PROMPT)
      await shell.waitFor('off')
      await shell.run('set -x', PROMPT)
      const length = shell.output.length
      await shell.run('echo traced', PROMPT)
      expect(shell.output.slice(length)).toContain('+ echo traced')
    })

    it('SHELL-09 says nothing at a change of folder when the locale of the user does not exist', async () => {
      const home = createHome({ '.bash_profile': `PS1='${PROMPT}'\nexport LC_ALL=xx_YY.UTF-8\n`, 'a b/x': '' })
      const shell = await start(home, installed)
      const from = shell.output.length
      await shell.run('cd "a b"', PROMPT)
      await shell.run('echo here', PROMPT)
      expect(shell.output.slice(from)).not.toMatch(/warning|setlocale/)
      expect(shell.folders.at(-1)).toMatch(/\/a%20b$/)
    })

    it('keeps a PROMPT_COMMAND array', async () => {
      if (bash === '/bin/bash') return
      const home = createHome({ '.bash_profile': `PS1='${PROMPT}'\nPROMPT_COMMAND=('FIRST=$?' 'SECOND=1')\n` })
      const shell = await start(home, installed)
      await shell.run('false', PROMPT)
      await shell.run('echo "hooks:$FIRST:$SECOND"', PROMPT)
      await shell.waitFor('hooks:1:1')
      expect(commandMarks(shell)).toEqual(['C', 'D;1', 'C', 'D;0'])
    })

    it('INPUT-16 says that arrows move the cursor along the line, but not where they take what is suggested', async () => {
      const shell = await start(createHome({ '.bash_profile': BASHRC }), installed)
      await shell.run('BLE_VERSION=0.4', PROMPT)
      expect(shell.options('A')).toEqual(['cl=line', ''])
    })
  })
})

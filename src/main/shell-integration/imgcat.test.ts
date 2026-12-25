import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { shellKind } from '../shell/find-shell'
import type { ShellLaunch } from '../shell/shell-launch'
import { installShellIntegration } from './install'
import { integrateShell } from './integrate-shell'
import { FixtureHome, LiveShell } from './live-shell'

const PROMPT = 'ready> '
const SHELLS = ['/bin/zsh', '/bin/bash', '/opt/homebrew/bin/bash', '/usr/local/bin/bash'].filter(existsSync)

/** The smallest PNG there is. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const sequence = (data: Buffer, size: number | null = data.length): string =>
  `\u001b]1337;File=inline=1${size === null ? '' : `;size=${size}`}:${data.toString('base64')}\u0007\r\n`

function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const ends = Buffer.alloc(8)
  ends.writeUInt32BE(data.length, 0)
  ends.writeUInt32BE(crc32(body), 4)
  return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)])
}

/** A black PNG, one pixel high. */
function pngLine(width: number): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(1, 4)
  header[8] = 8
  return Buffer.concat([PNG.subarray(0, 8), pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(Buffer.alloc(width + 1))), pngChunk('IEND', Buffer.alloc(0))])
}

describe.each(SHELLS)('IMG-06 imgcat in %s', (path) => {
  const dir = mkdtempSync(join(tmpdir(), 'retro-term shell integration '))
  const installed = installShellIntegration(dir)
  const profile = shellKind(path) === 'zsh' ? '.zshrc' : '.bash_profile'
  const setPrompt = shellKind(path) === 'zsh' ? `PROMPT='${PROMPT}'\n` : `PS1='${PROMPT}'\n`
  const homes: FixtureHome[] = []
  const shells: LiveShell[] = []

  afterEach(() => {
    for (const shell of shells.splice(0)) shell.kill()
    for (const home of homes.splice(0)) home.remove()
  })
  afterAll(() => {
    rmSync(dir, { recursive: true })
  })

  async function start(config = '', files: Readonly<Record<string, string>> = {}): Promise<LiveShell> {
    const home = new FixtureHome({ [profile]: `${setPrompt}${config}`, ...files })
    homes.push(home)
    writeFileSync(join(home.path, 'dot.png'), PNG)
    writeFileSync(join(home.path, "it's a (nice) $pic.png"), PNG)
    const env = { HOME: home.path, PATH: `${home.path}/bin:/usr/bin:/bin`, TERM: 'xterm-256color', LANG: 'en_US.UTF-8', USER: 'tester' }
    if (existsSync(join(home.path, 'bin/imgcat'))) chmodSync(join(home.path, 'bin/imgcat'), 0o755)
    const launch: ShellLaunch = { file: path, cwd: home.path, name: shellKind(path) ?? '', ...integrateShell(path, env, installed) }
    const shell = new LiveShell(launch)
    shells.push(shell)
    await shell.waitFor(PROMPT)
    return shell
  }

  /** Runs a line and returns what it printed, without its echo and the marks. */
  async function outputOf(shell: LiveShell, line: string): Promise<string> {
    const from = shell.output.length
    await shell.run(`${line}; echo "code"":$?"`, PROMPT)
    await shell.until(() => shell.output.slice(from).includes('code:'), 'exit code')
    const output = shell.output.slice(from).split('\u001b]133;').map((part, index) => (index === 0 ? part : part.slice(part.indexOf('\u0007') + 1))).join('')
    return output.slice(0, output.indexOf('\n', output.indexOf('code:')))
  }

  it('sends a file as an inline picture', async () => {
    const output = await outputOf(await start(), 'imgcat dot.png')
    expect(output).toContain(sequence(PNG))
    expect(output).toContain('code:0')
  })

  it('takes several files, whatever their names', async () => {
    const output = await outputOf(await start(), `imgcat dot.png "it's a (nice) \\$pic.png" ./dot.png`)
    expect(output.split(sequence(PNG))).toHaveLength(4)
  })

  it('sends data of every kind and size unharmed', async () => {
    const shell = await start()
    const data = Buffer.from(Array.from({ length: 200_000 }, (_, index) => (index * 7 + (index >> 8)) % 256))
    writeFileSync(join(homes[0]?.path ?? '', 'large.gif'), Buffer.concat([Buffer.from('GIF89a'), data]))
    expect(await outputOf(shell, 'imgcat large.gif')).toContain(sequence(Buffer.concat([Buffer.from('GIF89a'), data])))
  })

  it('reads standard input, by itself or as -', async () => {
    const shell = await start()
    expect(await outputOf(shell, 'cat dot.png | imgcat')).toContain(sequence(PNG, null))
    expect(await outputOf(shell, 'imgcat - < dot.png')).toContain(sequence(PNG, null))
    expect(await outputOf(shell, 'imgcat <(cat dot.png)')).toContain(sequence(PNG, null))
    expect(await outputOf(shell, 'imgcat < /dev/null')).toMatch(/imgcat: \/dev\/stdin: empty[^]*code:1/)
  })

  it('begins to send only when it has everything, so that nothing can get between', async () => {
    const shell = await start()
    const output = await outputOf(shell, '{ sleep 0.3; echo between >/dev/tty; cat dot.png; } | imgcat')
    expect(output).toMatch(/between\r\n[^]*1337/)
    expect(output).toContain(sequence(PNG, null))
  })

  it('alone, or asked for help, explains itself', async () => {
    const shell = await start()
    const alone = await outputOf(shell, 'imgcat')
    expect(alone).toContain('usage: imgcat file ...')
    expect(alone).toContain('code:2')
    expect(await outputOf(shell, 'imgcat --help')).toMatch(/usage: imgcat file \.\.\.[^]*code:0/)
    expect(await outputOf(shell, 'imgcat -W 10 dot.png')).toMatch(/imgcat: no option -W[^]*code:2/)
    expect(shell.output).not.toContain('\u001b]1337')
  })

  it('refuses politely when its output goes to a pipe or a file', async () => {
    const shell = await start()
    expect(await outputOf(shell, 'imgcat dot.png | cat')).toContain('imgcat: the output is not a terminal')
    expect(await outputOf(shell, 'imgcat dot.png > out')).toMatch(/imgcat: the output is not a terminal[^]*code:1/)
    expect(await outputOf(shell, 'wc -c < out')).toMatch(/\b0\b/)
    expect(shell.output).not.toContain('\u001b]1337')
  })

  it('says what is wrong with a file and goes on with the next', async () => {
    const shell = await start('', { 'notes.txt': 'hello\n', 'folder/x': '', empty: '' })
    const output = await outputOf(shell, 'imgcat missing.png notes.txt folder empty dot.png')
    expect(output).toContain('imgcat: missing.png: no such file')
    expect(output).toContain('imgcat: notes.txt: not a picture')
    expect(output).toContain('imgcat: folder: not a file')
    expect(output).toContain('imgcat: empty: not a picture')
    expect(output).toContain(sequence(PNG))
    expect(output).toContain('code:1')
  })

  it('does not send what the terminal would refuse', async () => {
    const shell = await start()
    await shell.run('{ cat dot.png; dd if=/dev/zero bs=1048576 count=25 2>/dev/null; } > huge.png', PROMPT)
    const output = await outputOf(shell, 'imgcat huge.png')
    expect(output).toContain('imgcat: huge.png: larger than 24 MB')
    expect(await outputOf(shell, 'cat huge.png | imgcat')).toContain('imgcat: /dev/stdin: larger than 24 MB')
    expect(shell.output).not.toContain('\u001b]1337')
  })

  it('IMG-05 says so when a picture has more pixels than the terminal shows', async () => {
    const shell = await start()
    const home = homes[0]?.path ?? ''
    writeFileSync(join(home, 'wide.png'), pngLine(4097))
    writeFileSync(join(home, 'just right.png'), pngLine(4096))
    const output = await outputOf(shell, `imgcat wide.png "$PWD/wide.png" 'just right.png'`)
    expect(output).toContain('imgcat: wide.png: larger than 4096 x 4096 pixels')
    expect(output).toContain(`imgcat: ${home}/wide.png: larger than 4096 x 4096 pixels`)
    expect(output.split('\u001b]1337')).toHaveLength(2)
    expect(output).toContain(sequence(pngLine(4096)))
  })

  describe('leaves the user alone', () => {
    it.each([
      ['a function', "imgcat() { echo mi''ne; }\n", {}],
      ['an alias', "alias imgcat='echo mi\"\"ne'\n", {}],
      ['a program', '', { 'bin/imgcat': "#!/bin/sh\necho mi''ne\n" }],
    ])('%s of that name wins', async (_what, config, files) => {
      const shell = await start(config, files)
      const output = await outputOf(shell, 'imgcat dot.png')
      expect(output).toContain('mine')
      expect(output).not.toContain('\u001b]1337')
      // Nor is anything left of ours.
      expect(await outputOf(shell, 'type _retro_term_imgcat')).toMatch(/not found/)
    })

    it('works with strict and unusual settings, and the shell lives on', async () => {
      const strict = [
        'set -e', 'set -u', 'set -o noclobber', 'set -o pipefail', "IFS='1i=;'",
        "alias base64='echo broken'", "alias printf='echo broken'", "alias cat='echo broken'",
        ...['base64', 'tr', 'stat', 'file', 'printf'].map((name) => `function ${name} { echo broken; }`), '',
      ].join('\n')
      const shell = await start(strict)
      expect(await outputOf(shell, 'imgcat dot.png')).toContain(sequence(PNG))
      expect(await outputOf(shell, '/bin/cat dot.png | imgcat')).toContain(sequence(PNG, null))
      expect(await outputOf(shell, 'imgcat missing.png || true')).toContain('no such file')
      expect(await outputOf(shell, 'imgcat || true')).toContain('usage:')
      expect(shell.output).not.toMatch(/broken\r|unbound|parameter not set/)
    })

    it('leaves no variables behind and no options changed', async () => {
      const shell = await start()
      await shell.run('set > before; set -o >> before', PROMPT)
      await outputOf(shell, 'imgcat dot.png missing.png')
      await shell.run('set > after; set -o >> after', PROMPT)
      const output = await outputOf(shell, "diff before after | grep '^[<>] [A-Za-z_]*[= ]' | cut -c 1-40")
      const changed = [...output.matchAll(/^[<>] (\w+)/gm)].map(([, name = '']) => name).filter((name) => !SHELL_OWN.has(name))
      expect(changed).toEqual([])
    })
  })
})

/** Variables that change with every command, imgcat or not. */
const SHELL_OWN = new Set([
  '_', 'BASH_LINENO', 'LINENO', 'PIPESTATUS', 'RANDOM', 'SECONDS', 'SRANDOM', 'EPOCHREALTIME', 'EPOCHSECONDS', 'HISTCMD', 'TTYIDLE', 'status',
  'pipestatus', 'history', 'historywords', 'BASH_COMMAND', '_retro_term_count', '_retro_term_ran', '_retro_term_running', 'code', 'BASH_MONOSECONDS',
  'argv', 'jobstates', 'jobtexts', 'jobdirs', 'ZSH_EVAL_CONTEXT', 'COLUMNS', 'LINES',
])

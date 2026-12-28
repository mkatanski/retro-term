import { execFile } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ApiCall } from '@shared/api'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FAKE_STATE } from '../api/fake-page'
import { LiveApi } from '../api/live-api'
import { shellKind } from '../shell/find-shell'
import type { ShellLaunch } from '../shell/shell-launch'
import { installShellIntegration } from './install'
import { installCommands, pathWith } from './install-commands'
import { integrateShell } from './integrate-shell'
import { FixtureHome, LiveShell } from './live-shell'

const SYSTEM = '/usr/bin:/bin'
const dir = mkdtempSync(join(tmpdir(), "retro-term it's a folder "))
const plainDir = mkdtempSync(join(tmpdir(), 'retro-term-commands-'))
const commands = installCommands([join(dir, 'bin'), join(plainDir, 'bin')])
const retro = join(plainDir, 'bin/retro')

afterAll(() => {
  for (const folder of [dir, plainDir]) rmSync(folder, { recursive: true })
})

let api: LiveApi
beforeEach(() => {
  api = new LiveApi()
})
afterEach(() => {
  api.stop()
})

interface Outcome {
  readonly code: number
  readonly out: string
  readonly error: string
}

function run(file: string, args: readonly string[], env: Readonly<Record<string, string>>, input = ''): Promise<Outcome> {
  return new Promise((resolve) => {
    const child = execFile(file, args, { env: { ...env } }, (error, out, problem) => {
      resolve({ code: error === null ? 0 : Number(error.code ?? -1), out, error: problem })
    })
    child.stdin?.end(input)
  })
}

/** What the page was asked for besides hello. */
const asked = (): ApiCall[] => api.page.calls.filter(({ method }) => method !== 'hello')

describe('API-09 the command retro', () => {
  const type = (...args: string[]): Promise<Outcome> => run(retro, args, api.shell().env)

  it.each<[string[], ApiCall]>([
    [['osd', 'ACCESS GRANTED'], { method: 'osd.show', label: 'ACCESS GRANTED', value: '' }],
    [['osd', 'TRACE', '40'], { method: 'osd.show', label: 'TRACE', value: 40 }],
    [['osd', 'TRACE', '.5'], { method: 'osd.show', label: 'TRACE', value: 0.5 }],
    [['osd', 'PORT', '8080'], { method: 'osd.show', label: 'PORT', value: '8080' }],
    [['osd', 'ON', 'true'], { method: 'osd.show', label: 'ON', value: 'true' }],
    [['osd', '-1', '007'], { method: 'osd.show', label: '-1', value: '007' }],
    [['effect', 'glitch'], { method: 'effect.play', effect: 'glitch' }],
    [['sound', 'ping'], { method: 'sound.play', sound: 'ping' }],
    [['set', 'phosphor=green', 'brightness=0.4', 'glow=.5', 'keyClicks=false', 'load='],
      { method: 'monitor.set', values: { phosphor: 'green', brightness: 0.4, glow: 0.5, keyClicks: false, load: null } }],
    [['lamps', 'activity=1', 'fault='], { method: 'lamps.set', lamps: { activity: 1, fault: null } }],
    [['idle', 'on'], { method: 'idle.set', on: true }],
    [['idle', 'off'], { method: 'idle.set', on: false }],
    [['remove'], { method: 'scene.remove', id: null }],
    [['remove', 'hud'], { method: 'scene.remove', id: 'hud' }],
    [['release'], { method: 'release' }],
    [['call', 'release'], { method: 'release' }],
    [['call', 'keys.set', '{"1":{"legend":"SCAN"}}'], { method: 'keys.set', keys: { 1: { legend: 'SCAN', light: 0 } } }],
  ])('%j', async (args, call) => {
    expect(await type(...args)).toEqual({ code: 0, out: '', error: '' })
    expect(asked()).toEqual([call])
    expect(api.page.calls[0]).toEqual({ method: 'hello', name: 'retro', part: null })
  })

  it('writes any text correctly into JSON', async () => {
    for (const text of ['say "hi"', 'back\\slash\\', '\\"', "it's", 'zażółć 📟', '$HOME `id` $(id)', '%s\\n', '*', '-n', '{"a":1}', '=', 'a&b']) {
      expect(await type('osd', text, `${text}!`)).toEqual({ code: 0, out: '', error: '' })
      expect(asked().at(-1)).toEqual({ method: 'osd.show', label: text, value: `${text}!` })
    }
    await type('osd', 'one\ntwo\tthree\x1b')
    expect(asked().at(-1)).toEqual({ method: 'osd.show', label: 'one two three ', value: '' })
  })

  it('reads JSON from the input, also over several lines, and prints what it gets', async () => {
    const scene = JSON.stringify({ id: 'hud', elements: [{ type: 'text', at: [1, 1], text: 'a "b" \\' }] }, null, 2)
    expect(await run(retro, ['call', 'scene.show', '-'], api.shell().env, scene)).toEqual({ code: 0, out: '', error: '' })
    expect(asked()).toMatchObject([{ method: 'scene.show', scene: { id: 'hud', elements: [{ text: 'a "b" \\' }] } }])
    const got = await type('get')
    expect(JSON.parse(got.out)).toEqual(FAKE_STATE)
    expect(JSON.parse((await type('call', 'effect.play', '{"name":"roll"}')).out)).toEqual({ played: true })
  })

  it('sends a scene as large as they come', async () => {
    const elements = Array.from({ length: 512 }, (_, index) => ({ type: 'text', id: `t${index}`, at: [0, 0], text: 'x'.repeat(200) }))
    expect(await run(retro, ['call', 'scene.show', '-'], api.shell().env, JSON.stringify({ id: 'x', elements }))).toEqual({ code: 0, out: '', error: '' })
    expect(asked()).toHaveLength(1)
  })

  it.each([
    [['set', 'brightness=7'], 'retro: brightness must be a number from 0 to 1\n'],
    [['set', 'phosphor=red'], 'retro: phosphor must be one of color, ice, green, amber, p7\n'],
    [['effect', '"\\'], 'retro: name must be one of glitch, flash, roll, degauss\n'],
    [['call', 'a"b\\c'], /^retro: There is no method a"b\\c, only hello/],
    [['call', 'monitor.set', '{"glow":'], 'retro: This line is not JSON\n'],
  ])('%j says what is wrong', async (args, message) => {
    const { code, out, error } = await type(...args)
    expect([code, out]).toEqual([1, ''])
    expect(error).toMatch(message)
    expect(asked()).toEqual([])
  })

  it('says what the monitor refuses', async () => {
    api.page.refusals.set('scene.remove', 'There is no scene "hud"')
    expect(await type('remove', 'hud')).toEqual({ code: 1, out: '', error: 'retro: There is no scene "hud"\n' })
  })

  it.each([
    [['osd'], 'osd takes a label'], [['osd', 'a', 'b', 'c'], 'osd takes a label'], [['effect'], 'effect takes one name'],
    [['set'], 'set takes at least'], [['set', 'glow'], 'glow is not NAME=VALUE'], [['set', '=1'], '=1 is not NAME=VALUE'],
    [['idle', 'maybe'], 'idle takes on or off'], [['release', 'all'], 'release takes nothing'], [['frobnicate'], 'there is no command frobnicate'],
  ])('%j is explained before anything is sent', async (args, message) => {
    const { code, out, error } = await type(...args)
    expect([code, out]).toEqual([1, ''])
    expect(error).toContain(`retro: ${message}`)
    expect(error).toContain('usage: retro osd LABEL')
    expect(api.page.calls).toEqual([])
  })

  it('explains itself', async () => {
    expect(await type()).toMatchObject({ code: 1, out: '', error: expect.stringContaining('usage: retro') as string })
    expect(await type('--help')).toMatchObject({ code: 0, out: expect.stringContaining('usage: retro') as string, error: '' })
  })

  it('says so outside of Retro-Term, when the interface is off, and when the channel is closed', async () => {
    expect(await run(retro, ['release'], { PATH: SYSTEM })).toEqual({ code: 1, out: '', error: 'retro: this shell does not run in Retro-Term\n' })
    const { env } = api.shell('one')
    api.service.turn(false)
    expect(await run(retro, ['release'], env)).toMatchObject({ code: 1, error: 'retro: the monitor does not listen. Programs may be turned off in its settings\n' })
    api.service.turn(true)
    api.service.endSession('one')
    expect(await run(retro, ['release'], env)).toEqual({ code: 1, out: '', error: 'retro: No open channel has this token\n' })
  })

  it('what it sets stays: it is one client, however often it is called', async () => {
    const { env } = api.shell()
    for (const phosphor of ['green', 'ice']) await run(retro, ['set', `phosphor=${phosphor}`], env)
    expect(new Set(api.page.requests.map(({ client }) => client)).size).toBe(1)
    expect(api.page.gone).toEqual([])
  })
})

describe('API-09 the folder of commands', () => {
  it('holds a program that others can only read', () => {
    expect(statSync(retro).mode & 0o777).toBe(0o755)
  })

  it('comes last in PATH, and once', () => {
    expect(pathWith('/ours', '/a:/b')).toEqual({ PATH: '/a:/b:/ours' })
    expect(pathWith('/ours', '/ours:/a')).toEqual({ PATH: '/a:/ours' })
    expect(pathWith('/ours')).toEqual({ PATH: '/usr/bin:/bin:/usr/sbin:/sbin:/ours' })
    expect(pathWith(null, '/a')).toEqual({})
  })

  it('is one without blanks and colons, which would break files that people have written', () => {
    expect(commands).toBe(join(plainDir, 'bin'))
    expect(existsSync(join(dir, 'bin'))).toBe(false)
    const warn = vi.spyOn(console, 'warn').mockReturnValue()
    expect(installCommands([join(dir, 'bin'), join(plainDir, 'a:b')])).toBeNull()
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it.each([
    ['tcsh', '/bin/tcsh', ['-f', '-c', 'setenv PATH /opt/x/bin:$PATH && echo fine']],
    ['make', '/usr/bin/make', ['-f', 'Makefile']],
    ['sh', '/bin/sh', ['-c', 'env PATH=$PATH:/opt/x sh -c "echo fine"']],
  ])('lets %s add to PATH without quotes', async (_what, file, args) => {
    const home = new FixtureHome({ Makefile: 'all:\n\t@PATH=$(PATH):/opt/x/bin echo fine\n' })
    const env = { HOME: home.path, ...pathWith(commands, SYSTEM) }
    expect(await run('/bin/sh', ['-c', 'cd "$HOME" && exec "$@"', 'sh', file, ...args], env)).toMatchObject({ code: 0, out: 'fine\n' })
    home.remove()
    // In a new home the make of macOS looks for its tools anew, which takes long on a busy machine.
  }, 60_000)

  it('is left out when it cannot be written', () => {
    const plain = join(plainDir, 'file')
    writeFileSync(plain, '')
    const warn = vi.spyOn(console, 'warn').mockReturnValue()
    expect(installCommands([join(plain, 'bin')])).toBeNull()
    expect(installCommands([join(plain, 'bin'), join(plainDir, 'other')])).toBe(join(plainDir, 'other'))
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })
})

const PROMPT = 'ready> '
const SHELLS = ['/bin/zsh', '/bin/bash', '/opt/homebrew/bin/bash', '/usr/local/bin/bash'].filter(existsSync)

describe.each(SHELLS)('API-09 retro in %s', (path) => {
  const isZsh = shellKind(path) === 'zsh'
  const profile = isZsh ? '.zshrc' : '.bash_profile'
  const setPrompt = isZsh ? `PROMPT='${PROMPT}'\n` : `PS1='${PROMPT}'\n`
  const installed = installShellIntegration(join(dir, 'integration'))
  const homes: FixtureHome[] = []
  const shells: LiveShell[] = []

  afterEach(() => {
    for (const shell of shells.splice(0)) shell.kill()
    for (const home of homes.splice(0)) home.remove()
  })

  async function start(config = '', files: Readonly<Record<string, string>> = {}): Promise<LiveShell> {
    const home = new FixtureHome({ [profile]: `${setPrompt}${config}`, ...files })
    homes.push(home)
    if (existsSync(join(home.path, 'bin/retro'))) chmodSync(join(home.path, 'bin/retro'), 0o755)
    const env = {
      HOME: home.path, TERM: 'xterm-256color', LANG: 'en_US.UTF-8', USER: 'tester', BASH_SILENCE_DEPRECATION_WARNING: '1',
      ...pathWith(commands, `${home.path}/bin:${SYSTEM}`), ...api.shell().env,
    }
    const launch: ShellLaunch = { file: path, cwd: home.path, name: shellKind(path), ...integrateShell(path, env, installed) }
    const shell = new LiveShell(launch)
    shells.push(shell)
    await shell.waitFor(PROMPT)
    return shell
  }

  it('is there to type and for scripts', async () => {
    const shell = await start('', { 'game.sh': '#!/bin/sh\nretro osd "ACCESS GRANTED" && retro effect glitch\n' })
    await shell.run('retro set phosphor=green', PROMPT)
    await shell.run('sh game.sh', PROMPT)
    expect(asked()).toMatchObject([{ method: 'monitor.set' }, { method: 'osd.show', label: 'ACCESS GRANTED' }, { method: 'effect.play' }])
  })

  it('is there even when a start-up file sets PATH anew', async () => {
    const shell = await start(`export PATH=${SYSTEM}\nset -u\nIFS=e\nalias printf=false\n`)
    await shell.run('retro osd "it\'s \\"here\\""', PROMPT)
    expect(asked()).toEqual([{ method: 'osd.show', label: 'it\'s "here"', value: '' }])
    const from = shell.output.length
    await shell.run('retro nonsense; echo "code"":$?"', PROMPT)
    expect(shell.output.slice(from)).toMatch(/there is no command nonsense[^]*code:1/)
  })

  it.each([
    ['a function', "retro() { echo mi''ne; }\n", {}],
    ['an alias', "alias retro='echo mi\"\"ne'\n", {}],
    ['a program', '', { 'bin/retro': "#!/bin/sh\necho mi''ne\n" }],
  ])('%s of that name wins', async (_what, config, files) => {
    const shell = await start(config, files)
    await shell.run('retro release', PROMPT)
    expect(shell.output).toContain('mine')
    expect(api.page.calls).toEqual([])
  })
})

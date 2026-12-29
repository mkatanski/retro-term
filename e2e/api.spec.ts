import { existsSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { API_ERRORS, API_LIMITS } from '../src/shared/api'
import { Program, readDoor } from './support/api'
import { openChannel, showChannel } from './support/channels'
import { expect, test } from './support/fixtures'

// What main does by itself. What programs can do on the monitor is tested where that is done.

test('API-01 the socket lies in a folder that only the user can enter, one for each instance, gone after quitting', async ({ launch }) => {
  const [one, two] = await Promise.all([launch(), launch()])
  const [first, second] = [await readDoor(one), await readDoor(two)]
  for (const { socket } of [first, second]) {
    expect(statSync(socket).isSocket()).toBe(true)
    expect(statSync(dirname(socket)).mode & 0o777).toBe(0o700)
  }
  expect(first.socket).not.toBe(second.socket)
  await one.close()
  expect(existsSync(dirname(first.socket))).toBe(false)
  await new Program(second).expectWelcome(second.token)
})

test('API-01 what a crashed app left behind is cleared away at the next start', async ({ launch }) => {
  const term = await launch()
  const { socket } = await readDoor(term)
  const child = term.app.process()
  const ended = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGKILL')
  await ended
  expect(existsSync(socket)).toBe(true)
  await launch({ dirs: term.dirs })
  expect(existsSync(dirname(socket))).toBe(false)
})

test('API-02 every channel has a token of its own, which ends with it and takes its programs along', async ({ term }) => {
  const first = await readDoor(term)
  await openChannel(term, 2)
  const second = await readDoor(term)
  expect(second.socket).toBe(first.socket)
  expect(second.token).not.toBe(first.token)

  const [mine, theirs] = [new Program(first), new Program(second)]
  await mine.expectWelcome(first.token)
  await theirs.expectWelcome(second.token)
  await term.start('exit')
  await term.expectChannel(1)
  await theirs.expectGone()
  expect(mine.isOpen).toBe(true)

  const late = new Program(second)
  expect((await late.reply(late.call('hello', { token: second.token }))).error?.code).toBe(API_ERRORS.token)
  await late.expectGone()
  await showChannel(term, 1)
})

test('API-02 without a token nothing is done', async ({ term }) => {
  const door = await readDoor(term)
  const program = new Program(door)
  expect((await program.reply(program.call('monitor.set', { phosphor: 'green' }))).error?.code).toBe(API_ERRORS.greeting)
  await program.expectGone()
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
})

test('API-02 a page that is loaded anew leaves no program waiting', async ({ term }) => {
  const door = await readDoor(term)
  const program = new Program(door)
  await program.expectWelcome(door.token)
  await term.page.reload()
  await program.expectGone()
  await term.waitForPrompt()
  const next = await readDoor(term, 'next')
  expect(next.token).not.toBe(door.token)
  await new Program(next).expectWelcome(next.token)
})

test('API-03 says what is wrong with a call and where', async ({ term }) => {
  const door = await readDoor(term)
  const program = new Program(door)
  await program.expectWelcome(door.token)
  const error = async (method: string, params?: unknown): Promise<unknown> => (await program.reply(program.call(method, params))).error
  expect(await error('scene.shwo')).toEqual({ code: API_ERRORS.method, message: expect.stringMatching(/^There is no method scene\.shwo, only hello, /) })
  expect(await error('monitor.set', { phosphor: 'red' })).toEqual({ code: API_ERRORS.params, message: 'phosphor must be one of color, ice, green, amber, p7' })
  expect(await error('monitor.set', { sound: true })).toEqual({ code: API_ERRORS.params, message: 'sound is not known here' })
  expect(await error('scene.show', { id: 'x', elements: [{ type: 'dot', at: [1] }] })).toEqual({ code: API_ERRORS.params, message: 'elements[0].at must be a list of two numbers' })
  program.say('{"jsonrpc"\n')
  expect((await program.reply(null)).error).toEqual({ code: API_ERRORS.parse, message: 'This line is not JSON' })
  program.say(`${'x'.repeat(API_LIMITS.lineBytes + 1)}\n`)
  await expect.poll(() => program.replies.at(-1)?.error?.message).toBe('A line has at most 262144 bytes')
  expect(program.isOpen).toBe(true)
  await expect(term.root).toHaveAttribute('data-phosphor', 'amber')
})

test('API-07 turned off, nothing listens and everybody is let go; turned on, the same shells can go on', async ({ launch }) => {
  const term = await launch({ settings: { api: false } })
  const door = await readDoor(term)
  expect(door.token).not.toBe('')
  expect(existsSync(door.socket)).toBe(false)
  expect(await term.run('retro release')).toContain('retro: the monitor does not listen')

  const turn = (api: boolean): Promise<unknown> => term.page.evaluate((on) => window.retroTerm.settings.set({ api: on }), api)
  await turn(true)
  const program = new Program(door)
  await program.expectWelcome(door.token)
  await turn(false)
  await program.expectGone()
  expect(existsSync(door.socket)).toBe(false)
})

test('API-08 keys arrive as fast as ever while a program sends as much as it can', async ({ term }) => {
  const door = await readDoor(term)
  const programs = Array.from({ length: 4 }, () => new Program(door))
  for (const program of programs) await program.expectWelcome(door.token)

  let isOn = true
  const lines = [
    `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'monitor.get' })}\n`.repeat(500),
    `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'scene.show', params: { id: 7, elements: 'x'.repeat(200_000) } })}\n`,
    'x'.repeat(2_000_000),
    '{}\n'.repeat(50_000),
  ]
  programs.forEach(({ socket }, index) => {
    const flood = (): void => {
      while (isOn && !socket.destroyed && socket.write(lines[index] ?? ''));
    }
    socket.on('drain', flood)
    flood()
  })
  await term.run(`echo ${'latency'.repeat(12)}`)
  const { inputLatency } = await term.stats()
  isOn = false
  for (const { socket } of programs) socket.destroy()

  const sorted = [...inputLatency].slice(-84).sort((a, b) => a - b)
  expect(sorted.length).toBeGreaterThan(50)
  expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThan(5)
})

test('API-09 retro is there for whoever types and for scripts, in zsh and bash', async ({ launch }) => {
  // Two starts of the app, and six of the client: 15 to 28 s on a Mac with a load of 38.
  test.slow()
  const script = '#!/bin/sh\nretro frobnicate 2>&1 | head -1\nretro call nothing\necho "code:$?"\n'
  const profile = "PS1='ready> '\n"
  for (const shell of ['/bin/zsh', '/bin/bash']) {
    const term = await launch({
      env: { RETRO_TERM_SHELL: shell, BASH_SILENCE_DEPRECATION_WARNING: '1' }, files: { 'game.sh': script, '.bash_profile': profile },
    })
    expect(await term.run('retro --help')).toContain('usage: retro osd LABEL')
    const screen = await term.run('clear; sh game.sh')
    expect(screen).toContain('retro: there is no command frobnicate')
    expect(screen).toContain('retro: There is no method nothing')
    expect(screen).toContain('code:1')
    await term.close()
  }
})

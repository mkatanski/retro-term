import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { encodeEnd, encodeHi, encodeSay, END_REASONS } from '@shared/api'
import { spawn } from 'node-pty'
import { describe, expect, it, onTestFinished } from 'vitest'
import { encodeError, encodeEvent, encodeResult } from './json-rpc'
import { FAKE_STATE } from './fake-page'

/** Colours and modes that zsh puts around its prompt. */
const ESC = '\x1b'
const CONTROLS = new RegExp(`${ESC}\\[[\\d;?]*[A-Za-z]`, 'g')
const SHELLS = [['zsh', ['-f']], ['bash', ['--norc', '--noprofile']]] as const

/** A real shell in a folder of its own, waiting at its prompt. */
async function shell(name: string, args: readonly string[]) {
  const folder = mkdtempSync(join(tmpdir(), 'rt-prompt-'))
  const pty = spawn(`/bin/${name}`, [...args], { cols: 200, rows: 24, cwd: folder, env: { PATH: '/usr/bin:/bin', TERM: 'xterm-256color', PS1: 'ready> ', BASH_SILENCE_DEPRECATION_WARNING: '1' } })
  onTestFinished(() => {
    pty.kill('SIGKILL')
    rmSync(folder, { recursive: true, force: true })
  })
  let text = ''
  pty.onData((data) => { text += data })
  await expect.poll(() => text, { timeout: 5_000 }).toContain('ready>')
  const plain = (): string => text.replace(CONTROLS, '')
  return {
    has: (file: string) => existsSync(join(folder, file)),
    /** Types it, presses Enter, and waits until the shell has carried out what it takes it for. */
    enter: async (typed: string): Promise<void> => {
      text = ''
      pty.write(typed)
      await expect.poll(plain, { timeout: 5_000, interval: 5 }).toContain(typed.slice(3, 12))
      text = ''
      pty.write('\r')
      await expect.poll(plain, { timeout: 5_000, interval: 5 }).toMatch(/not found[^]*ready> $/)
    },
  }
}

/** The same numbers each time. */
function createChance(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fff_ffff
    return state % below
  }
}

const EVIL = ['$(touch x)', '`touch x`', "';touch x;'", '";touch x;"', '\ntouch x\n', '&& touch x', '| touch x', '> x', '\\', '!!', '\u009c;touch x', '%0a', 'zażółć', '\x04']

/** Every kind of answer and event, with names and texts by chance. */
function lines(count: number): string[] {
  const chance = createChance(1979)
  const pick = (): string => Array.from({ length: 1 + chance(4) }, () => EVIL[chance(EVIL.length)] ?? '').join('')
  const { values } = FAKE_STATE
  const kinds = [
    () => encodeError(pick(), 'method', `There is no method ${pick()}`),
    () => encodeError(null, 'params', `${pick()} is not known here`),
    () => encodeError(chance(100), 'refused', `There is no scene "${pick()}"`),
    () => encodeResult(pick(), { protocol: 1, ...FAKE_STATE }),
    () => encodeResult(pick(), { played: true }),
    () => encodeResult(pick(), null),
    () => encodeEvent({ name: 'key', key: 1 + chance(5), action: chance(2) === 0 ? 'press' : 'release' }),
    () => encodeEvent({ name: 'resize', cols: chance(300), rows: chance(100) }),
    () => encodeEvent({ name: 'shown', shown: true }),
    () => encodeEvent({ name: 'idle', idle: false }),
    () => encodeEvent({ name: 'values', values }),
  ]
  return Array.from({ length: count }, (_, index) => kinds[index % kinds.length]?.() ?? '')
}

const TAG = '01234567'
const say = (line: string): string => encodeSay(TAG, '0a1b2c3d', line)
const HI = encodeHi(TAG, '0'.repeat(32))
const ENDS = END_REASONS.map((reason) => encodeEnd(TAG, reason))
const SAFE = /^\]1979;[A-Za-z0-9_:-]+$/

describe('REMOTE-04 what we send can do no harm where it is not expected', () => {
  it('has only letters, digits, -, _ and : in it, whatever the program has said', () => {
    for (const line of [...lines(2_000).map(say), HI, ...ENDS]) {
      expect([line.startsWith('\x1b'), line.endsWith('\x1b\\')]).toEqual([true, true])
      expect(line.slice(1, -2)).toMatch(SAFE)
    }
  })

  it.each(SHELLS)('runs nothing at the prompt of %s, not even with Enter', async (name, args) => {
    const { enter, has } = await shell(name, args)
    for (const said of [...lines(11).map(say), HI, ...ENDS]) {
      await enter(said)
      expect(has('x'), said).toBe(false)
    }
  }, 30_000)

  it.each(SHELLS)('as JSON the same would have run in %s, so this test can see it', async (name, args) => {
    const { enter, has } = await shell(name, args)
    await enter(`\x1b]1979;${encodeError(1, 'method', 'There is no method $(touch x)').trim()}\x1b\\`)
    expect(has('x')).toBe(true)
  })
})

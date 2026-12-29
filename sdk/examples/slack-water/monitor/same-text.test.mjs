import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveApi } from '../../../../src/main/api/live-api.ts'
import { FarMonitor } from '../../../../src/main/api/player-terminal.ts'
import { parseCall } from '../../../../src/shared/api/index.ts'
import { marksOf } from '../../../../src/shared/api/marks.ts'
import { createWatch, sweep } from '../harbour/world.mjs'
import { careful, lineOf, readWorld } from '../testing/operators.mjs'
import { playInSteps } from '../testing/play.mjs'

// The game itself, in a pseudo terminal, with the real client and the socket and parser of the app.
vi.setConfig({ testTimeout: 120_000 })

let api
beforeEach(() => { api = new LiveApi() })
afterEach(() => { api.stop() })

/** What somebody types who plays this watch well, and who also pauses, asks for help, steers with the arrows and mistypes. */
function keysOf(seed) {
  const decide = careful()
  const keys = []
  for (let world = createWatch(seed); !world.over;) {
    const orders = decide(readWorld(world))
    keys.push(Object.entries(orders).map((order) => `${lineOf(order).toLowerCase()}\r`))
    world = sweep(world, orders).world
  }
  // Nothing of this changes the watch, or the orders above would no longer suit it.
  keys[5].push('\t', '\x1b[C', '\x1b[D')
  keys[12].push(' ', 'k 270\r', ' ')
  keys[20].push('help\r', '\r', 'q 999\r')
  keys.at(-1).push('horn\r')
  return keys
}

/** There is no such tmux, and none on the PATH, so nobody's is asked. */
const TMUX = { TMUX: '/nowhere/default,1,0', TMUX_PANE: '%0', TERM: 'tmux-256color', PATH: '/usr/bin:/bin' }
const [FIRST, LAST] = ['\x1b7\x1b[?6l\x1b[', '\x1b8']

/** The text without what stands between these two, which are the marks and the blanks in their place, and how many there were. */
function withoutMarks(written) {
  const [start, ...parts] = written.split(FIRST)
  const cells = parts.map((part) => part.slice(0, part.indexOf(LAST)))
  return { text: start + parts.map((part) => part.slice(part.indexOf(LAST) + LAST.length)).join(''), cells }
}

/** What is said to a monitor through the terminal, which no terminal shows, as it is or wrapped for tmux. */
const ESC = '\x1b'
const SAID = new RegExp(`${ESC}\\]1979;([a-z]+)[^${ESC}]*${ESC}\\\\|${ESC}Ptmux;${ESC}${ESC}\\]1979;([a-z]+)[^${ESC}]*${ESC}${ESC}\\\\${ESC}\\\\`, 'g')

/** The text without that, and the words. */
const apart = (written) => ({ text: written.replaceAll(SAID, ''), words: [...written.matchAll(SAID)].map(([, word, inTmux]) => word ?? inTmux) })

/** Where two long texts are different: the whole of them helps nobody. */
function expectSame(one, other) {
  let at = 0
  while (at < one.length && one[at] === other[at]) at += 1
  expect(JSON.stringify(one.slice(at, at + 80))).toBe(JSON.stringify(other.slice(at, at + 80)))
}

describe('SW-41 the monitor gives no advantage', () => {
  it('leaves the text of a whole watch as it is, byte for byte, from the first to the last', async () => {
    const keys = keysOf(4711)
    const [alone, lit] = await Promise.all([{}, api.shell().env].map((env) => playInSteps({ seed: 4711, env, keysFor: (now) => keys[now] })))
    expect(lit.sweeps).toBe(120)
    // Elsewhere it asks once whether there is a monitor, and beside the socket never.
    expect([apart(alone.written).words, apart(lit.written).words]).toEqual([['hello'], []])
    expectSame(lit.written, apart(alone.written).text)
    expect(Buffer.byteLength(lit.written)).toBeGreaterThan(50_000)
    expect([alone.exitCode, lit.exitCode]).toEqual([0, 0])
    // And there was a monitor all the time, which was asked for something in every sweep.
    expect(api.page.calls.length).toBeGreaterThan(200)
    expect(api.page.calls.at(-1)).toEqual({ method: 'effect.play', effect: 'degauss' })
  })

  it('REMOTE-54 writes the same text with a monitor that it reaches through the terminal, as over ssh', async () => {
    const keys = keysOf(4711)
    let far
    const follow = (pty) => {
      far = new FarMonitor((text) => { pty.write(text) })
      pty.onData((data) => { far.read(data) })
    }
    const [alone, lit] = await Promise.all([{}, { follow }].map((options) => playInSteps({ seed: 4711, env: {}, keysFor: (now) => keys[now], ...options })))
    const { text, words } = apart(lit.written)
    expectSame(text, apart(alone.written).text)
    expect([words.slice(0, 2), words.at(-1)]).toEqual([['hello', 'open'], 'bye'])
    // There was light in every sweep, and nothing of it that the app would refuse.
    expect(far.calls.length).toBeGreaterThan(200)
    expect(far.calls.filter(({ method, params }) => 'problem' in parseCall(method, params))).toEqual([])
    expect(far.calls.at(-1)).toMatchObject({ method: 'effect.play', params: { name: 'degauss' } })
    expect([alone.exitCode, lit.exitCode]).toEqual([0, 0])
  })

  it('REMOTE-46 in tmux it is the same but for two cells, which belong to the monitor', async () => {
    const keys = keysOf(4711)
    const [alone, lit] = await Promise.all([TMUX, { ...TMUX, ...api.shell().env }].map((env) => playInSteps({ seed: 4711, env, keysFor: (now) => keys[now] })))
    const { text, cells } = withoutMarks(lit.written)
    expectSame(text, apart(alone.written).text)
    expect(cells.length).toBeGreaterThan(120)
    const [, part] = api.page.calls
    const [first, last] = marksOf(part.part.marks)
    expect(part).toMatchObject({ method: 'part.set', part: { cols: 80, rows: 24 } })
    expect(new Set(cells)).toEqual(new Set([`0;8m\x1b[1;1H${first}\x1b[24;80H${last}`]))
    // The screen has been given back, and nothing is written to the one of the shell.
    expect(lit.written.endsWith('\x1b[0m\x1b[?25h\x1b[?1049l')).toBe(true)
    expect([alone.exitCode, lit.exitCode]).toEqual([0, 0])
    expect(api.page.calls.length).toBeGreaterThan(200)
  })
})

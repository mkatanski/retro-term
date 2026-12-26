import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Terminal } from '@xterm/headless/lib-headless/xterm-headless.mjs'
import { expect, it } from 'vitest'
import { Stand } from '../copy'
import { Hunt } from '../find'
import { TerminalSession } from './terminal-session'

const COLS = 120
const ROWS = 20_000
const TEXT = 'The quick brown fox jumps over the lazy dog. '.repeat(3)

interface Written {
  write(data: string, done: () => void): void
}

async function fill(terminal: Written): Promise<void> {
  for (let row = 0; row < ROWS; row += 1_000) {
    const text = Array.from({ length: 1_000 }, (_, index) => `\x1b[3${index % 8}m${row + index}\x1b[m ${TEXT}`.slice(0, COLS)).join('\r\n')
    await new Promise<void>((resolve) => { terminal.write(`${text}\r\n`, resolve) })
  }
}

setFlagsFromString('--expose-gc')
const collectGarbage = runInNewContext('gc') as () => void

/** Bytes in use. What a buffer held is counted as free only once it has been swept, a little after the collection. */
async function used(): Promise<number> {
  for (let round = 0; round < 3; round += 1) {
    collectGarbage()
    await new Promise((resolve) => { setImmediate(resolve) })
  }
  const { heapUsed, external } = process.memoryUsage()
  return heapUsed + external
}

/** Nothing that was measured goes before the end, or it would count against what comes after it. */
const kept: object[] = []

/** Bytes that stay taken by what `create` returns. */
async function bytesOf(create: () => Promise<object>): Promise<number> {
  const before = await used()
  kept.push(await create())
  return (await used()) - before
}

const createSession = async (): Promise<TerminalSession> => {
  const session = new TerminalSession({ cols: COLS, rows: 40, scrollback: ROWS, now: () => 1, mayFlash: () => true })
  await fill(session)
  session.sync()
  return session
}

it('NFR-11 a channel with a full history and a search in it takes little more than xterm alone, and gives back what is dropped', async () => {
  const alone = await bytesOf(async () => {
    const terminal = new Terminal({ cols: COLS, rows: 40, scrollback: ROWS, allowProposedApi: true })
    await fill(terminal)
    return terminal
  })
  // About 1.6 KB for each row: 12 bytes for each cell and what holds them.
  expect(alone / ROWS).toBeGreaterThan(COLS * 12)
  expect(alone / ROWS).toBeLessThan(COLS * 12 * 1.5)

  const channel = await bytesOf(async () => {
    const session = await createSession()
    const hunt = new Hunt(new Stand(session, 1))
    hunt.look('fox', false)
    hunt.advance(() => 0)
    expect(hunt.tally?.count).toBeGreaterThan(ROWS)
    return { session, hunt }
  })
  expect(channel / alone).toBeGreaterThan(0.9)
  expect(channel / alone).toBeLessThan(1.5)

  const shortened = await bytesOf(async () => {
    const session = await createSession()
    session.setHistory(1_000)
    return session
  })
  expect(shortened / alone).toBeGreaterThan(0)
  expect(shortened / alone).toBeLessThan(0.15)
}, 30_000)

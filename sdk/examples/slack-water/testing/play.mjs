// Plays one watch in a real pseudo terminal of 80 by 24, without anything of Retro-Term in its environment, and
// prints three screens of it. The operator sees the screen and nothing else.
//
//   node sdk/examples/slack-water/testing/play.mjs [seed] [ms a sweep]
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import xterm from '@xterm/headless'
import { spawn } from 'node-pty'
import { WATCH } from '../harbour/rules.mjs'
import { careful, lineOf } from './operators.mjs'
import { readScreen } from './reader.mjs'

const GAME = join(import.meta.dirname, '..', 'main.mjs')
const [COLUMNS, ROWS] = [80, 24]

/** A program in a terminal of its own: its screen, its keys and its end. */
export function openPty(program, options, { env = {}, columns = COLUMNS, rows = ROWS } = {}) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('RETRO_TERM')))
  const screen = new xterm.Terminal({ cols: columns, rows, allowProposedApi: true })
  const pty = spawn(program, options, { name: 'xterm-256color', cols: columns, rows, env: { ...clean, ...env } })
  let ended = null
  let written = ''
  pty.onData((data) => { written += data; screen.write(data) })
  pty.onExit((end) => { ended = end })
  return {
    pty,
    type: (text) => pty.write(text),
    rows: () => Array.from({ length: rows }, (_, row) => screen.buffer.active.getLine(row)?.translateToString().padEnd(columns) ?? ''),
    text() { return this.rows().map((row) => row.trimEnd()).join('\n') },
    isAlternate: () => screen.buffer.active.type === 'alternate',
    written: () => written,
    ended: () => ended,
    async until(isTrue, ms = 60_000) {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(5)) if (isTrue()) return
      throw new Error(`Waited in vain for ${isTrue}. The screen:\n${this.text()}`)
    },
  }
}

/** Plays a whole watch and gives its screens: in the middle of it, paused, and the report. */
export async function playWatch({ seed, sweepMs }) {
  const game = openPty(process.execPath, [GAME, '--seed', String(seed)], { env: { SLACK_WATER_SWEEP_MS: String(sweepMs) } })
  const time = () => /SLACK WATER {3}(\d\d:\d\d)/.exec(game.text())?.[1] ?? ''
  const screens = {}
  const decide = careful()
  await game.until(() => game.text().includes('ENTER: YOUR WATCH BEGINS'))
  game.type('\r')
  await game.until(() => readScreen(game.rows()) !== null)
  let seen = ''
  while (!game.text().includes('YOUR WATCH IS OVER') && !game.text().includes('YOU ARE RELIEVED')) {
    const now = readScreen(game.rows())
    if (now !== null && time() !== seen) {
      seen = time()
      const [order] = Object.entries(decide(now))
      if (order) game.type(`${lineOf(order).toLowerCase()}\r`)
      if (seen >= '02:14' && !screens.playing) {
        if (order) await game.until(() => game.text().includes('SENT'), 2000).catch(() => {})
        screens.playing = game.text()
        game.type(' ')
        await game.until(() => game.text().includes('PAUSED'))
        // The night stands still, however long it takes.
        await sleep(3 * sweepMs)
        screens.paused = game.text()
        game.type(' ')
        await game.until(() => !game.text().includes('PAUSED'))
      }
    }
    if (game.ended()) throw new Error(`The game ended:\n${game.text()}`)
    await sleep(5)
  }
  // The bytes of a page may come in pieces: its last line is there when all of it is.
  await game.until(() => game.text().includes('QUIT: GO HOME'))
  screens.report = game.text()
  game.type('quit\r')
  await game.until(() => game.ended() !== null)
  const isGivenBack = !game.isAlternate() && game.written().endsWith('\x1b[0m\x1b[?25h\x1b[?1049l')
  return { ...screens, exitCode: game.ended().exitCode, isGivenBack }
}

/** The clock of the game, which stands still until the game gets a signal. Then a sweep has passed. */
const CLOCK = `data:text/javascript,${encodeURIComponent("let now = 0; process.uptime = () => now; process.on('SIGUSR2', () => { now += 60 })")}`

/**
 * Plays a whole watch in which no time passes while something is typed, so that the same keys always write the same bytes.
 * `keysFor(sweep)` gives what is typed in this sweep, one text after the other. `env` may have a monitor in it. `follow` gets the
 * pseudo terminal at the beginning, to be a terminal that answers.
 */
export async function playInSteps({ seed, env, keysFor, follow = () => {} }) {
  const game = openPty(process.execPath, ['--import', CLOCK, GAME, '--seed', String(seed)], { env })
  follow(game.pty)
  const time = () => /SLACK WATER {3}(\d\d:\d\d)/.exec(game.text())?.[1] ?? ''
  /** A line has been taken when it is gone from the last row. */
  const typed = async (keys) => {
    const before = game.written().length
    game.type(keys)
    await game.until(() => game.written().length > before && game.rows().at(-1).startsWith('> _'))
  }
  await game.until(() => game.text().includes('ENTER: YOUR WATCH BEGINS'))
  await typed('\r')
  let sweeps = 0
  while (!game.text().includes('QUIT: GO HOME')) {
    for (const keys of keysFor(sweeps)) await typed(keys)
    const before = time()
    process.kill(game.pty.pid, 'SIGUSR2')
    await game.until(() => time() !== before)
    sweeps += 1
    // The bytes of a page may come in pieces.
    if (sweeps === WATCH) await game.until(() => game.text().includes('QUIT: GO HOME'))
  }
  game.type('quit\r')
  await game.until(() => game.ended() !== null)
  return { sweeps, written: game.written(), exitCode: game.ended().exitCode }
}

if (process.argv[1] === import.meta.filename) {
  const { exitCode, isGivenBack, ...screens } = await playWatch({ seed: Number(process.argv[2] ?? 4711), sweepMs: Number(process.argv[3] ?? 250) })
  for (const [name, text] of Object.entries(screens)) console.log(`--- ${name} ${'-'.repeat(75 - name.length)}\n${text}`)
  console.log(`--- quit, exit code ${exitCode}, the terminal is ${isGivenBack ? '' : 'NOT '}given back`)
}

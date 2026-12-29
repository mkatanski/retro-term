#!/usr/bin/env node
// Slack Water: two hours at the radar of a harbour in fog. Runs in any terminal of 80 by 24 characters.
//
//   node sdk/examples/slack-water/main.mjs [--seed 4711] [--calm]
//
// Here the parts meet: keys go into the game, time goes into the game, and what is to be seen comes out of it. It is always
// written as text, all of it. If there is a monitor like that of Retro-Term, it lays light over that text.
import { createGame } from './game.mjs'
import { openMonitor } from './monitor/monitor.mjs'
import { readOptions, USAGE } from './options.mjs'
import { draw, placesOf } from './text/draw.mjs'
import { openTerminal } from './text/terminal.mjs'

/** How often the clock looks, in ms. */
const TICK = 40
/** Codes for the shell when a signal ends the game: 128 and its number. */
const SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGQUIT: 131, SIGTERM: 143 }

/** The seed that was asked for, then any others. */
function* seedsFrom(seed) {
  if (seed !== undefined) yield seed
  for (;;) yield 1 + Math.floor(Math.random() * 99_999)
}

function play({ seed, calm }) {
  const { stdin, stdout, env } = process
  const seeds = seedsFrom(seed)
  // Only tests set this: nobody wants to wait for eight minutes.
  const sweepMs = Number(env.SLACK_WATER_SWEEP_MS) || undefined
  const game = createGame({ seeds: () => seeds.next().value, calm, sweepMs, columns: stdout.columns, rows: stdout.rows })

  function show() {
    if (game.isOver) {
      leave(0)
      return
    }
    const view = game.view()
    terminal.show(draw(view))
    monitor.show(view, placesOf(view))
  }

  /** Every way out but a crash. The screen comes first: it is needed in any case. The keyboard comes last: a monitor far away answers there. */
  async function leave(code) {
    terminal.close()
    await monitor.close()
    process.exit(code)
  }

  const monitor = openMonitor({
    give(line) {
      game.give(line)
      show()
    },
  })
  const terminal = openTerminal({
    stdin,
    input: monitor.input,
    stdout,
    onKey(key) {
      if (key.ctrl && key.name === 'c') leave(SIGNALS.SIGINT)
      else {
        game.press(key)
        show()
      }
    },
    onResize(columns, rows) {
      game.resize(columns, rows)
      show()
    },
  })
  giveBackAtTheEnd(terminal, leave)

  function tick(last) {
    const now = process.uptime()
    const events = game.pass((now - last) * 1000)
    if (events) {
      show()
      monitor.play(events)
    }
    setTimeout(tick, TICK, now)
  }
  show()
  tick(process.uptime())
}

/** However the game ends, the terminal is given back first. */
function giveBackAtTheEnd(terminal, leave) {
  process.on('exit', terminal.leave)
  for (const [signal, code] of Object.entries(SIGNALS)) process.on(signal, () => leave(code))
  process.on('uncaughtException', (error) => {
    terminal.leave()
    console.error(error)
    process.exit(1)
  })
  // The terminal has been closed: there is nobody left to play for.
  for (const stream of [process.stdin, process.stdout]) for (const end of ['error', 'end']) stream.on(end, () => leave(SIGNALS.SIGHUP))
}

function fail(message) {
  console.error(`slack-water: ${message}`)
  process.exitCode = 1
}

const { problem, help, ...options } = readOptions()
if (problem) fail(`${problem}. Try --help`)
else if (help) console.log(USAGE)
else if (process.stdin.isTTY && process.stdout.isTTY) play(options)
else fail('it needs a terminal to play in, not a pipe or a file')

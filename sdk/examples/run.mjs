// What the examples have in common: connect, play until Ctrl+C or until the monitor hangs up, and leave no trace.
import { connect } from '../retro-term.mjs'

const ALTERNATE_SCREEN = '\x1b[?1049h\x1b[?25l'
const BACK = '\x1b[?25h\x1b[?1049l'

/** `play` gets the monitor and a function that ends the program. With `fullScreen` the text of the shell comes back afterwards. */
export async function run(name, play, { fullScreen = false } = {}) {
  let monitor
  try {
    monitor = await connect({ name })
  } catch (error) {
    console.error(`${name}: ${error.message}`)
    process.exitCode = 1
    return
  }
  const ended = new Promise((resolve) => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, resolve)
    monitor.on('close', resolve)
    if (fullScreen) process.stdout.write(ALTERNATE_SCREEN)
    // A mistake in the example ends it as well.
    play(monitor, resolve).catch((error) => {
      if (monitor.isOpen) resolve(error)
    })
  })
  const problem = await ended
  // Takes everything back that this program has shown or set.
  await monitor.close()
  if (fullScreen) process.stdout.write(BACK)
  if (problem instanceof Error) console.error(`${name}: ${problem.message}`)
  process.exit(problem instanceof Error ? 1 : 0)
}

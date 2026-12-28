// What if there is no monitor, or it goes away?
//
// Then nothing happens, and nobody is told. Whether the game was not started in Retro-Term, or programs are turned off in the
// settings, or the monitor refuses: `use` is never called. When it goes away later, `tell` does nothing any more. What was held
// is given back in any case, even if the game crashes, so there is nothing to clean up here.
//
// In tmux the game has only a part of the screen. `markPart` tells the monitor which one, by a mark in its first and in its last
// cell. They are blank on every page of the watch, and blank again when the connection ends.
import { connect, markPart } from '../../../retro-term.mjs'

/** Calls `use` with the monitor once it has answered. The game does not wait for that. Gives a function that leaves it. */
export function reach(use, env = process.env) {
  let monitor
  connect({ name: 'slack-water', env }).then((found) => {
    monitor = found
    // A monitor that knows nothing of parts would lay its light over another pane.
    if (markPart(monitor, { env }) === null) return monitor.close()
    return use(monitor)
  }, () => undefined)
  return async () => { await monitor?.close() }
}

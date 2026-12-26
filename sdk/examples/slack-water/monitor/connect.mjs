// What if there is no monitor, or it goes away?
//
// Then nothing happens, and nobody is told. Whether the game was not started in Retro-Term, or programs are turned off in the
// settings, or the monitor refuses: `use` is never called. When it goes away later, `tell` does nothing any more. What was held
// is given back in any case, even if the game crashes, so there is nothing to clean up here.
import { connect } from '../../../retro-term.mjs'

/** Calls `use` with the monitor once it has answered. The game does not wait for that. Gives a function that leaves it. */
export function reach(use, env = process.env) {
  // A scene counts the cells of the whole screen. In tmux the game has only a part of it and cannot know which.
  if (env.TMUX) return async () => undefined
  let monitor
  connect({ name: 'slack-water', env }).then((found) => {
    monitor = found
    use(monitor)
  }, () => undefined)
  return async () => { await monitor?.close() }
}

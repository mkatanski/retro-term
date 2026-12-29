// What if there is no monitor, or it goes away?
//
// Then nothing happens, and nobody is told. `followMonitor` finds the monitor wherever it is: the player may sit in front of this
// computer, or in front of one far away and have come by ssh. There the player is asked first, on the monitor itself. If this is
// no Retro-Term, or programs are turned off in its settings, or the player says no, `use` is never called.
//
// When the monitor goes away later, because a line was cut or the player has taken it back, `use` hears `undefined`, and `tell` does
// nothing any more. It may come again, and then it is a new one, which holds nothing. What was held is given back in any case, even
// if the game crashes, so there is nothing to clean up here.
//
// A monitor far away answers where the player types. So the game reads its keys from `input`, where these answers are left out.
// In tmux the first and the last cell of its part show the monitor where that is. They are blank on every page of the watch.
import { followMonitor } from '../../../retro-term.mjs'

/** Calls `use` with each monitor, and with undefined when it has gone. The game waits for neither. Gives `input`, and `close` to leave. */
export const reach = (use, env) => followMonitor({ name: 'slack-water', env }, use)

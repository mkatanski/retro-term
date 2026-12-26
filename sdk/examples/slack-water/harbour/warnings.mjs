// What will happen soon if nobody is told anything. Nothing is guessed: the next sweeps are simply played ahead.
import { AHEAD, WATCH } from './rules.mjs'
import { sail } from './sail.mjs'

/** The worst first, then the soonest. */
export function forecast(world) {
  const found = []
  let future = world
  for (let sweeps = 1; sweeps <= AHEAD && world.sweep + sweeps <= WATCH; sweeps += 1) {
    const { world: next, events, near } = sail(future)
    for (const { type: kind, ships, miles, aground = false } of events) {
      if (kind === 'near' || kind === 'incident') found.push({ kind, ships, in: sweeps, miles, aground })
    }
    // Two who pass come closer than they were when it began to count.
    for (const one of found) if (one.kind === 'near') one.miles = Math.min(one.miles, near[one.ships.join(' ')] ?? Infinity)
    future = next
  }
  const weight = (one) => (one.kind === 'incident' ? 0 : AHEAD) + one.in
  return found.sort((a, b) => weight(a) - weight(b))
}

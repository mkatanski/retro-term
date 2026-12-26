// What if the user turns a knob that I hold?
//
// Then it is the user's. The monitor takes the value from us at once, and tells of it with the event `values`. A program
// that set it again would fight with its user, so this one leaves it alone until the next watch.

/** Gives `hold(values, sweep)`: the values as the game wants them now; null gives one back. */
export function createHand(monitor) {
  const asked = {}
  /** What the monitor has confirmed. Before that, news that are on their way still tell of the value before. */
  const held = {}
  let clock = 0
  const theirs = new Set()

  monitor.on('values', ({ values }) => {
    // What we give back or have given back may be anything.
    const ours = Object.keys(held).filter((name) => held[name] !== null && asked[name] !== null)
    for (const name of ours) if (values[name] !== held[name] && values[name] !== asked[name]) theirs.add(name)
  })

  return function hold(values, sweep) {
    if (sweep < clock) {
      // Another watch has begun: what the user took may be asked for again.
      for (const name of theirs) for (const known of [asked, held]) delete known[name]
      theirs.clear()
    }
    clock = sweep
    const news = Object.fromEntries(Object.entries(values).filter(([name, value]) => !theirs.has(name) && asked[name] !== value))
    if (Object.keys(news).length === 0) return
    Object.assign(asked, news)
    monitor.set(news).then(() => Object.assign(held, news), () => undefined)
  }
}

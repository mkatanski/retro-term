import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LiveApi } from '../../../../src/main/api/live-api.ts'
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

describe('SW-41 the monitor gives no advantage', () => {
  it('leaves the text of a whole watch as it is, byte for byte, from the first to the last', async () => {
    const keys = keysOf(4711)
    const [alone, lit] = await Promise.all([{}, api.shell().env].map((env) => playInSteps({ seed: 4711, env, keysFor: (now) => keys[now] })))
    expect(lit.sweeps).toBe(120)
    expect(lit.written).toBe(alone.written)
    expect(Buffer.byteLength(lit.written)).toBeGreaterThan(50_000)
    expect([alone.exitCode, lit.exitCode]).toEqual([0, 0])
    // And there was a monitor all the time, which was asked for something in every sweep.
    expect(api.page.calls.length).toBeGreaterThan(200)
    expect(api.page.calls.at(-1)).toEqual({ method: 'effect.play', effect: 'degauss' })
  })
})

import { describe, expect, it } from 'vitest'
import { createMonitor } from '../testing/monitors.mjs'
import { createHand } from './hand.mjs'

const WANTED = { phosphor: 'p7', load: 0.29, idleMinutes: 0 }

/** The game holds its values, and the monitor has said so. */
async function open() {
  const monitor = createMonitor()
  const hold = createHand(monitor)
  hold(WANTED, 5)
  await monitor.answer()
  expect(monitor.take()).toEqual([['monitor.set', WANTED]])
  const change = (values) => monitor.emit('values', { values: { ...monitor.state.values, ...WANTED, ...values } })
  return { monitor, hold, change }
}

describe('SW-44 the hand of the user wins', () => {
  it('sends a value only when it is another one', async () => {
    const { monitor, hold } = await open()
    hold(WANTED, 6)
    expect(monitor.take()).toEqual([])
    hold({ ...WANTED, load: 0.32 }, 7)
    expect(monitor.take()).toEqual([['monitor.set', { load: 0.32 }]])
  })

  it('leaves a value alone that the user has changed, until the next watch, and no other', async () => {
    const { monitor, hold, change } = await open()
    change({ phosphor: 'green' })
    // Not even within the same sweep, for instance after a key.
    hold(WANTED, 5)
    expect(monitor.take()).toEqual([])
    hold({ ...WANTED, load: 0.32 }, 6)
    expect(monitor.take()).toEqual([['monitor.set', { load: 0.32 }]])
    hold({ phosphor: 'p7', load: null, idleMinutes: null }, 120)
    expect(monitor.take()).toEqual([['monitor.set', { load: null, idleMinutes: null }]])
    await monitor.answer()
    // The clock has gone back: another watch.
    hold(WANTED, 0)
    expect(monitor.take()).toEqual([['monitor.set', WANTED]])
    // Before that has been read there are news of another knob.
    change({ phosphor: 'green', load: null, brightness: 0.4 })
    await monitor.answer()
    change({ phosphor: 'amber' })
    hold({ ...WANTED, load: 0.41 }, 1)
    expect(monitor.take()).toEqual([['monitor.set', { load: 0.41 }]])
    hold({ ...WANTED, load: 0.41 }, 0)
    expect(monitor.take()).toEqual([['monitor.set', { phosphor: 'p7' }]])
  })

  it('is not deceived either when the answer and the news come at once, and the news are heard first', async () => {
    const { monitor, hold, change } = await open()
    hold({ ...WANTED, load: 0.32 }, 6)
    const answered = monitor.answer()
    change({ brightness: 0.2, load: 0.32 })
    await answered
    // Given back: what the user has set shows again.
    hold({ ...WANTED, load: null, idleMinutes: null }, 7)
    const again = monitor.answer()
    change({ load: null, idleMinutes: 5 })
    await again
    monitor.take()
    hold({ ...WANTED, load: 0.35 }, 8)
    expect(monitor.take()).toEqual([['monitor.set', { load: 0.35, idleMinutes: 0 }]])
  })

  it('asks again in the next watch also when news come before the monitor has answered', async () => {
    const { monitor, hold, change } = await open()
    change({ phosphor: 'green' })
    hold(WANTED, 0)
    monitor.take()
    change({ phosphor: 'green', brightness: 0.4 })
    await monitor.answer()
    hold(WANTED, 1)
    hold(WANTED, 0)
    expect(monitor.take()).toEqual([])
  })

  it('takes nothing for a change of the user that is not one of a value it holds', async () => {
    const { monitor, hold, change } = await open()
    change({ brightness: 0.2 })
    hold({ ...WANTED, load: null }, 6)
    await monitor.answer()
    monitor.take()
    // What it has given back may be anything.
    change({ load: null, brightness: 0.3 })
    hold({ ...WANTED, load: 0.35 }, 7)
    expect(monitor.take()).toEqual([['monitor.set', { load: 0.35 }]])
  })

  it('is not deceived by news that were on their way while it set something', async () => {
    const { monitor, hold, change } = await open()
    hold({ ...WANTED, load: 0.32 }, 6)
    // The user turns another knob, and the monitor has not read the new load yet.
    change({ brightness: 0.2 })
    await monitor.answer()
    change({ brightness: 0.3, load: 0.32 })
    monitor.take()
    hold({ ...WANTED, load: 0.35 }, 7)
    expect(monitor.take()).toEqual([['monitor.set', { load: 0.35 }]])
  })
})

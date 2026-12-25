import { describe, expect, it } from 'vitest'
import { createShadowKeeper } from './window-shadow'

function setup() {
  const calls: number[] = []
  const pending: { run: () => void; delay: number; cancelled: boolean }[] = []
  let t = 0
  const drawn = createShadowKeeper({
    invalidate: () => { calls.push(t) },
    after: (delay, run) => {
      const entry = { run, delay, cancelled: false }
      pending.push(entry)
      return () => { entry.cancelled = true }
    },
  })
  return { calls, drawn, pending, at: (next: number) => { t = next } }
}

describe('createShadowKeeper', () => {
  it('APP-13 takes the shadow anew when the page has drawn, and once more when the window has really shown that', () => {
    const { calls, drawn, pending, at } = setup()
    drawn()
    expect(calls).toEqual([0])
    at(1)
    for (const { run } of pending) run()
    expect(calls).toEqual([0, 1])
  })

  it('APP-13 waits for the end of a resize with the second look', () => {
    const { calls, drawn, pending } = setup()
    for (let index = 0; index < 50; index += 1) drawn()
    expect(calls).toHaveLength(50)
    expect(pending.filter(({ cancelled }) => !cancelled)).toHaveLength(1)
  })
})

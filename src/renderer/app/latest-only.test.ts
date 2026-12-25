import { describe, expect, it } from 'vitest'
import { createLatestOnly } from './latest-only'

function setUp() {
  const written: string[] = []
  const timers: { run: () => void; at: number }[] = []
  const clock = { time: 5 }
  const write = createLatestOnly<string>({
    clock: {
      now: () => clock.time,
      later: (run, seconds) => {
        timers.push({ run, at: clock.time + seconds })
        return () => undefined
      },
    },
    pause: 0.1,
    write: (value) => { written.push(value) },
  })
  const pass = (seconds: number): void => {
    clock.time += seconds
    for (const timer of timers.splice(0)) {
      if (timer.at <= clock.time) timer.run()
      else timers.push(timer)
    }
  }
  return { write, written, pass, timers }
}

describe('NFR-09 createLatestOnly', () => {
  it('passes the first value on at once and of a flood behind it only the last', () => {
    const { write, written, pass, timers } = setUp()
    write('first')
    for (let index = 0; index < 1000; index += 1) write(`title ${index}`)
    expect(written).toEqual(['first'])
    expect(timers).toHaveLength(1)
    pass(0.05)
    expect(written).toEqual(['first'])
    pass(0.05)
    expect(written).toEqual(['first', 'title 999'])
  })

  it('keeps the pause behind the late one, too, and none after a rest', () => {
    const { write, written, pass } = setUp()
    write('a')
    write('b')
    pass(0.1)
    write('c')
    expect(written).toEqual(['a', 'b'])
    pass(0.1)
    expect(written).toEqual(['a', 'b', 'c'])
    pass(0.1)
    write('d')
    expect(written).toEqual(['a', 'b', 'c', 'd'])
  })
})

import { describe, expect, it } from 'vitest'
import { createFrameLoop } from './frame-loop'

/** A clock moved by hand, with a 100 Hz display. */
function setup(next: (t: number) => number, paused = () => false) {
  let time = 0
  let frame: (() => void) | null = null
  let timer: { readonly at: number; readonly run: () => void } | null = null
  const ticks: number[] = []
  const loop = createFrameLoop({
    clock: {
      now: () => time,
      requestFrame: (run) => {
        frame = run
        return () => { frame = null }
      },
      later: (run, seconds) => {
        timer = { at: time + seconds, run }
        return () => { timer = null }
      },
    },
    paused,
    tick: (t) => {
      ticks.push(t)
      return next(t)
    },
  })
  const advance = (seconds: number): void => {
    for (const end = time + seconds; time < end - 1e-9;) {
      time = Math.round((time + 0.01) * 100) / 100
      if (timer !== null && timer.at <= time) {
        const { run } = timer
        timer = null
        run()
      }
      const run = frame
      frame = null
      run?.()
    }
  }
  return { loop, ticks, advance, isIdle: () => frame === null && timer === null }
}

describe('createFrameLoop', () => {
  it('does nothing until it is woken, then ticks once', () => {
    const { loop, ticks, advance, isIdle } = setup(() => Number.POSITIVE_INFINITY)
    advance(0.05)
    expect(ticks).toEqual([])
    loop.wake()
    loop.wake()
    advance(0.05)
    expect(ticks).toEqual([0.06])
    expect(isIdle()).toBe(true)
  })

  it('ticks every frame while asked to', () => {
    const { loop, ticks, advance } = setup((t) => t)
    loop.wake()
    advance(0.05)
    expect(ticks).toEqual([0.01, 0.02, 0.03, 0.04, 0.05])
  })

  it('sleeps until the time asked for, and can be woken earlier', () => {
    const { loop, ticks, advance } = setup((t) => t + 0.5)
    loop.wake()
    advance(0.4)
    expect(ticks).toHaveLength(1)
    advance(0.2)
    expect(ticks).toHaveLength(2)
    expect(ticks[1]).toBeCloseTo(0.51, 1)
    loop.wake()
    advance(0.02)
    expect(ticks).toHaveLength(3)
  })

  it('a wake during a tick is not lost', () => {
    let woken = false
    const wake: { run: () => void } = { run: () => undefined }
    const { loop, ticks, advance } = setup(() => {
      if (!woken) wake.run()
      woken = true
      return Number.POSITIVE_INFINITY
    })
    wake.run = loop.wake
    loop.wake()
    advance(0.05)
    expect(ticks).toHaveLength(2)
  })

  it('NFR-03 draws nothing while the window is hidden and goes on once it is woken', () => {
    let hidden = true
    const { loop, ticks, advance, isIdle } = setup((t) => t, () => hidden)
    loop.wake()
    advance(1)
    expect(ticks).toEqual([])
    expect(isIdle()).toBe(true)
    hidden = false
    loop.wake()
    advance(0.02)
    expect(ticks).toHaveLength(2)
  })

  it('stops for good', () => {
    const { loop, ticks, advance } = setup((t) => t)
    loop.wake()
    loop.stop()
    loop.wake()
    advance(0.05)
    expect(ticks).toEqual([])
  })
})

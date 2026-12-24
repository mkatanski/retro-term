import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioEngine } from './audio-engine'
import { FakeAudioContext } from './fake-audio-context'

const setUp = () => {
  const contexts: FakeAudioContext[] = []
  let draws = 0
  const engine = createAudioEngine({
    createContext: () => {
      const context = new FakeAudioContext()
      contexts.push(context)
      return context
    },
    random: () => (draws++ * 0.37) % 1,
  })
  const context = (): FakeAudioContext => {
    const latest = contexts.at(-1)
    if (latest === undefined) throw new Error('no context yet')
    return latest
  }
  return { engine, contexts, context }
}

const startedBy = (context: FakeAudioContext, action: () => void) => {
  const before = new Set(context.sources)
  action()
  return context.sources.filter((source) => !before.has(source))
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('sound off (SOUND-01)', () => {
  it('creates no AudioContext and plays nothing until enabled', async () => {
    const { engine, contexts } = setUp()
    engine.keyClick()
    engine.bell()
    engine.relay()
    engine.powerDown()
    await engine.setEnabled(false)
    engine.dispose()
    expect(contexts).toHaveLength(0)
    expect(engine.contextsCreated).toBe(0)
  })
})

describe('sound on (SOUND-02)', () => {
  it('starts one context with a quiet mains hum and a very faint line whine', async () => {
    const { engine, contexts, context } = setUp()
    await engine.setEnabled(true)
    await engine.setEnabled(true)
    expect(contexts).toHaveLength(1)
    expect(context().resumed).toBe(true)
    const pitches = context().oscillators.map((oscillator) => oscillator.frequency.value)
    expect(pitches).toContain(50)
    expect(pitches.some((pitch) => pitch > 15_000 && pitch < 16_000)).toBe(true)
    expect(context().oscillators.every((oscillator) => oscillator.startedAt !== null && oscillator.stoppedAt === null)).toBe(true)
    const humLevels = context().gains.slice(2).map((gain) => gain.gain.peak)
    expect(Math.max(...humLevels)).toBeLessThan(0.05)
    expect(Math.min(...humLevels)).toBeLessThan(0.003)
  })

  it.each(['keyClick', 'bell', 'relay', 'powerDown'] as const)('%s plays a short voice of its own', async (event) => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    const sources = startedBy(context(), () => engine[event]())
    expect(sources.length).toBeGreaterThan(0)
    for (const source of sources) {
      expect(source.startedAt).toBe(0)
      expect(source.stoppedAt).toBeGreaterThan(0)
      expect(source.stoppedAt).toBeLessThanOrEqual(0.6)
    }
  })

  it('varies the key clicks', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    const levels = [0, 1, 2, 3].map(() => {
      const before = context().gains.length
      engine.keyClick()
      context().currentTime += 1
      return context().gains[before]?.gain.peak
    })
    expect(new Set(levels).size).toBeGreaterThan(1)
  })

  it('never overlaps more than 8 key clicks', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    expect(startedBy(context(), () => Array.from({ length: 30 }, () => engine.keyClick()))).toHaveLength(8)
    context().currentTime = 1
    expect(startedBy(context(), () => engine.keyClick())).toHaveLength(1)
  })

  it('does not stack bells rung in a loop', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    const once = startedBy(context(), () => engine.bell()).length
    expect(startedBy(context(), () => Array.from({ length: 50 }, () => engine.bell()))).toHaveLength(0)
    context().currentTime = 0.5
    expect(startedBy(context(), () => engine.bell())).toHaveLength(once)
  })
})

describe('turning sound off (SOUND-03)', () => {
  it('ramps to silence and closes the context within 100 ms', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    context().currentTime = 3
    const done = engine.setEnabled(false)
    const master = context().gains[0]
    expect(master?.gain.events.at(-1)).toMatchObject({ kind: 'linear', value: 0 })
    expect(master?.gain.events.at(-1)?.time).toBeLessThanOrEqual(3.1)
    expect(startedBy(context(), () => engine.keyClick())).toHaveLength(0)
    expect(context().closed).toBe(false)
    await vi.advanceTimersByTimeAsync(100)
    await done
    expect(context().closed).toBe(true)
  })

  it('builds a fresh context when turned on again, and dispose closes it for good', async () => {
    const { engine, contexts } = setUp()
    await engine.setEnabled(true)
    void engine.setEnabled(false)
    await engine.setEnabled(true)
    await vi.advanceTimersByTimeAsync(100)
    expect(contexts.map((context) => context.closed)).toEqual([true, false])
    engine.dispose()
    await vi.advanceTimersByTimeAsync(100)
    await engine.setEnabled(true)
    expect(contexts.map((context) => context.closed)).toEqual([true, true])
    expect(engine.contextsCreated).toBe(2)
  })

  it('stays silent when the machine cannot give a context', async () => {
    const engine = createAudioEngine({
      createContext: () => {
        throw new Error('no output device')
      },
    })
    await expect(engine.setEnabled(true)).resolves.toBeUndefined()
    expect(() => engine.keyClick()).not.toThrow()
  })
})

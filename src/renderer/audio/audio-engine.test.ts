import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioEngine } from './audio-engine'
import { FakeAudioContext, FakeFilter, FakeGain, FakeNode, FakeOscillator, type FakeSource } from './fake-audio-context'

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

const FULL = { volume: 1, hum: 1, keyClicks: true }

const pitchesOf = (sources: readonly FakeSource[]): number[] =>
  sources.flatMap((source) => (source instanceof FakeOscillator ? [source.frequency.events[0]?.value ?? source.frequency.value] : []))

/** Everything between a node and the loudspeaker, which comes last. */
const pathOf = (node: FakeNode): FakeNode[] => node.outputs.flatMap((next) => (next instanceof FakeNode ? [next, ...pathOf(next)] : []))

/** All gains between a node and the loudspeaker, in this order. */
const gainsAfter = (node: FakeNode): FakeGain[] => pathOf(node).filter((next) => next instanceof FakeGain)

const endOf = (sources: readonly FakeSource[]): number => Math.max(...sources.map((source) => source.stoppedAt ?? Infinity))

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('sound off (SOUND-01)', () => {
  it('creates no AudioContext and plays nothing until enabled', async () => {
    const { engine, contexts } = setUp()
    engine.keyClick()
    engine.bell()
    engine.relay()
    engine.powerDown()
    engine.thump()
    engine.chime()
    engine.ping()
    engine.setLevels(FULL)
    engine.setLoad(1)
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
    const humLevels = context().oscillators.map((oscillator) => gainsAfter(oscillator)[0]?.gain.peak ?? 0)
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

  it.each(['keyClick', 'bell', 'relay', 'powerDown', 'thump', 'chime', 'ping'] as const)('%s reaches the loudspeaker, under the volume', async (event) => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    const [master] = context().gains
    for (const source of startedBy(context(), () => { engine[event]() })) {
      const path = pathOf(source)
      expect(path.at(-1)).toBe(context().destination)
      expect(path.at(-2)).toBe(master)
      // Noise is a hiss without its filter.
      if (!(source instanceof FakeOscillator)) expect(path[0]).toBeInstanceOf(FakeFilter)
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

describe('degauss coil (TUBE-03)', () => {
  it('thumps at mains frequency and buzzes for about 1.2 s', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    const sources = startedBy(context(), () => { engine.thump() })
    const pitches = pitchesOf(sources)
    expect(pitches).toContain(50)
    expect(pitches).toContain(100)
    expect(Math.max(...pitches)).toBeLessThan(200)
    // It fades into silence, so its last third is hardly heard.
    expect(endOf(sources)).toBeGreaterThan(1.5)
    expect(endOf(sources)).toBeLessThan(2.2)
  })
})

describe('call (CALL-03)', () => {
  it('is a chime of two different notes, one after the other', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    const sources = startedBy(context(), () => { engine.chime() })
    const strikes = [...new Set(sources.map((source) => source.startedAt ?? 0))].sort((a, b) => a - b)
    expect(strikes).toHaveLength(2)
    const [first = 0, second = 0] = strikes
    expect(second - first).toBeGreaterThan(0.2)
    expect(second - first).toBeLessThan(0.6)
    const lowest = strikes.map((strike) => Math.min(...pitchesOf(sources.filter((source) => source.startedAt === strike))))
    expect(new Set(lowest).size).toBe(2)
    expect(endOf(sources)).toBeLessThan(2)
  })

  it('sounds once, however many calls arrive within 2 s', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    expect(startedBy(context(), () => { engine.chime() }).length).toBeGreaterThan(0)
    for (const time of [0, 0.4, 1, 1.99]) {
      context().currentTime = time
      expect(startedBy(context(), () => { engine.chime() })).toHaveLength(0)
    }
    context().currentTime = 2
    expect(startedBy(context(), () => { engine.chime() }).length).toBeGreaterThan(0)
  })
})

describe('echo of the radar', () => {
  it('is far softer than the bell, and a crowd of echoes does not add up', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    const loudest = (action: () => void): number => {
      const before = context().gains.length
      action()
      return Math.max(...context().gains.slice(before).map((gain) => gain.gain.peak))
    }
    expect(loudest(() => { engine.ping() })).toBeLessThan(0.1 * loudest(() => { engine.bell() }))
    expect(startedBy(context(), () => { for (let echo = 0; echo < 50; echo += 1) engine.ping() })).toHaveLength(0)
    context().currentTime = 1
    expect(startedBy(context(), () => { engine.ping() }).length).toBeGreaterThan(0)
  })
})

describe('levels (LOAD-03)', () => {
  /** How much of the mains tone reaches the loudspeaker, as a share of its own level. */
  const humAt = ({ oscillators: [mains] }: FakeAudioContext, time: number): number =>
    mains === undefined ? 0 : gainsAfter(mains).slice(1).reduce((product, gain) => product * gain.gain.at(time), 1)

  /** Up to which pitch the buzz of the transformer gets through: how rough the hum sounds. */
  const roughnessAt = ({ oscillators }: FakeAudioContext, time: number): number => {
    const buzz = oscillators.find((oscillator) => oscillator.type === 'sawtooth')
    const [filter] = buzz === undefined ? [] : pathOf(buzz)
    return filter instanceof FakeFilter && filter.type === 'lowpass' ? filter.frequency.at(time) : Number.NaN
  }

  const started = async () => {
    const parts = setUp()
    await parts.engine.setEnabled(true)
    parts.context().currentTime = 5
    return parts
  }

  it('remembers what was set while the sound was off', async () => {
    const { engine, context } = setUp()
    engine.setLevels({ volume: 0, hum: 1, keyClicks: false })
    await engine.setEnabled(true)
    expect(context().gains[0]?.gain.at(1)).toBe(0)
    expect(startedBy(context(), () => { engine.keyClick() })).toHaveLength(0)
  })

  it('hums under the load that was reported while the sound was off', async () => {
    const [calm, loaded] = [setUp(), setUp()]
    loaded.engine.setLoad(1)
    for (const { engine } of [calm, loaded]) await engine.setEnabled(true)
    expect(humAt(loaded.context(), 1)).toBeGreaterThan(1.4 * humAt(calm.context(), 1))
    expect(roughnessAt(loaded.context(), 1)).toBeGreaterThan(2 * roughnessAt(calm.context(), 1))
  })

  it('makes everything louder with the volume, and only the hum with the hum', async () => {
    const { engine, context } = await started()
    const master = context().gains[0]
    const before = humAt(context(), 5)
    engine.setLevels({ volume: 0.7, hum: 1, keyClicks: true })
    expect(humAt(context(), 6)).toBeGreaterThan(2 * before)
    expect(master?.gain.at(6)).toBeCloseTo(master?.gain.at(4) ?? 0, 1)
    engine.setLevels({ volume: 1, hum: 0, keyClicks: true })
    expect(humAt(context(), 6)).toBeLessThan(0.001)
    expect(master?.gain.at(6)).toBeGreaterThan(1.3)
  })

  it('has no key clicks when they are turned off, but every other sound', async () => {
    const { engine, context } = await started()
    engine.setLevels({ ...FULL, keyClicks: false })
    expect(startedBy(context(), () => { engine.keyClick() })).toHaveLength(0)
    expect(startedBy(context(), () => { engine.relay() }).length).toBeGreaterThan(0)
  })

  it('lets the hum follow the load within about 2 s, and back again', async () => {
    const { engine, context } = await started()
    const calm = humAt(context(), 5)
    engine.setLoad(1)
    expect(humAt(context(), 5)).toBeCloseTo(calm)
    expect(humAt(context(), 5.3)).toBeLessThan(1.4 * calm)
    expect(humAt(context(), 7)).toBeGreaterThan(1.4 * calm)
    expect(humAt(context(), 20)).toBeLessThanOrEqual(2 * calm)
    context().currentTime = 20
    engine.setLoad(null)
    expect(humAt(context(), 30)).toBeCloseTo(calm)
  })

  it('makes the hum rougher with the load, at the same pace', async () => {
    const { engine, context } = await started()
    const calm = roughnessAt(context(), 5)
    engine.setLoad(1)
    expect(roughnessAt(context(), 5)).toBeCloseTo(calm)
    expect(roughnessAt(context(), 5.3)).toBeLessThan(2 * calm)
    expect(roughnessAt(context(), 7)).toBeGreaterThan(2 * calm)
    context().currentTime = 20
    engine.setLoad(null)
    expect(roughnessAt(context(), 40)).toBeCloseTo(calm)
  })

  it('never jumps, however the knobs are turned: a jump would click', async () => {
    const { engine, context } = setUp()
    await engine.setEnabled(true)
    let previous = 0
    let steepest = 0
    for (let ms = 0; ms < 6000; ms += 1) {
      const now = ms / 1000
      context().currentTime = now
      const level = humAt(context(), now)
      steepest = Math.max(steepest, Math.abs(level - previous))
      previous = level
      if (ms % 16 === 0) engine.setLevels({ volume: (ms * 0.37) % 1, hum: (ms * 0.61) % 1, keyClicks: true })
      if (ms % 700 === 0) engine.setLoad(ms % 1400 === 0 ? 1 : 0)
    }
    // Of a full scale of about 9: a change takes tens of milliseconds, not one sample.
    expect(steepest).toBeLessThan(0.4)
  })

  it('schedules nothing when nothing has changed', async () => {
    const { engine, context } = await started()
    engine.setLevels(FULL)
    engine.setLoad(0.5)
    const events = (): number => context().gains.reduce((sum, gain) => sum + gain.gain.events.length, 0)
    const before = events()
    engine.setLevels({ ...FULL })
    engine.setLoad(0.5)
    expect(events()).toBe(before)
  })

  it('leaves the hum silent once the power is gone', async () => {
    const { engine, context } = await started()
    engine.powerDown()
    context().currentTime = 6
    engine.setLoad(1)
    engine.setLevels(FULL)
    expect(humAt(context(), 7)).toBeLessThan(0.001)
  })
})

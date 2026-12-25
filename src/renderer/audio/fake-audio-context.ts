import type {
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  BufferLike,
  BufferSourceLike,
  FilterLike,
  GainLike,
  OscillatorLike,
} from './audio-types'

interface ParamEvent {
  readonly kind: 'set' | 'linear' | 'exponential' | 'target' | 'cancel'
  readonly value: number
  readonly time: number
  /** Of a target only. */
  readonly timeConstant?: number
}

/** A stand-in for WebAudio that only remembers what was built, for tests in Node. */
export class FakeParam implements AudioParamLike {
  readonly #now: () => number
  /** Everything that was asked for, in this order. */
  readonly events: ParamEvent[] = []
  /** What is still to be followed, by time. */
  #timeline: ParamEvent[] = []
  #initial = 0

  constructor(now: () => number) {
    this.#now = now
  }
  get value(): number {
    return this.at(this.#now())
  }
  set value(value: number) {
    this.#initial = value
  }
  setValueAtTime(value: number, time: number): void {
    this.#schedule({ kind: 'set', value, time })
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.#schedule({ kind: 'linear', value, time })
  }
  exponentialRampToValueAtTime(value: number, time: number): void {
    this.#schedule({ kind: 'exponential', value, time })
  }
  setTargetAtTime(value: number, time: number, timeConstant: number): void {
    this.#schedule({ kind: 'target', value, time, timeConstant })
  }
  cancelScheduledValues(time: number): void {
    this.events.push({ kind: 'cancel', value: this.value, time })
    this.#timeline = this.#timeline.filter((event) => event.time < time)
  }
  /** The value that WebAudio would give at this time. */
  at(time: number): number {
    let value = this.#initial
    let since = 0
    let target: ParamEvent | null = null
    const settle = (until: number): number =>
      target === null ? value : target.value + (value - target.value) * Math.exp(-(until - target.time) / (target.timeConstant ?? 1))
    for (const event of this.#timeline) {
      const ramps = event.kind === 'linear' || event.kind === 'exponential'
      if (event.time > time) {
        if (!ramps) break
        const share = (time - since) / (event.time - since)
        return event.kind === 'linear' ? value + (event.value - value) * share : value * (event.value / value) ** share
      }
      value = event.kind === 'target' ? settle(event.time) : event.value
      target = event.kind === 'target' ? event : null
      since = event.time
    }
    return settle(time)
  }
  get peak(): number {
    return Math.max(this.#initial, ...this.events.map((event) => event.value))
  }
  #schedule(event: ParamEvent): void {
    this.events.push(event)
    this.#timeline = [...this.#timeline, event].sort((a, b) => a.time - b.time)
  }
}

export class FakeNode implements AudioNodeLike {
  readonly outputs: AudioNodeLike[] = []
  connect(destination: AudioNodeLike): void {
    this.outputs.push(destination)
  }
  disconnect(): void {
    this.outputs.length = 0
  }
}

export class FakeGain extends FakeNode implements GainLike {
  readonly gain: FakeParam
  constructor(now: () => number) {
    super()
    this.gain = new FakeParam(now)
  }
}

export class FakeSource extends FakeNode {
  startedAt: number | null = null
  stoppedAt: number | null = null
  start(when = 0): void {
    if (this.startedAt !== null) throw new Error('started twice')
    this.startedAt = when
  }
  stop(when = 0): void {
    this.stoppedAt = when
  }
}

export class FakeOscillator extends FakeSource implements OscillatorLike {
  type: OscillatorType = 'sine'
  readonly frequency: FakeParam
  constructor(now: () => number) {
    super()
    this.frequency = new FakeParam(now)
  }
}

export class FakeBufferSource extends FakeSource implements BufferSourceLike {
  buffer: BufferLike | null = null
}

export class FakeFilter extends FakeNode implements FilterLike {
  type: BiquadFilterType = 'lowpass'
  readonly frequency: FakeParam
  readonly Q: FakeParam
  constructor(now: () => number) {
    super()
    this.frequency = new FakeParam(now)
    this.Q = new FakeParam(now)
  }
}

export class FakeAudioContext implements AudioContextLike {
  currentTime = 0
  readonly sampleRate = 8000
  readonly destination = new FakeNode()
  readonly oscillators: FakeOscillator[] = []
  readonly bufferSources: FakeBufferSource[] = []
  readonly gains: FakeGain[] = []
  readonly filters: FakeFilter[] = []
  resumed = false
  closed = false
  readonly #now = (): number => this.currentTime

  get sources(): FakeSource[] {
    return [...this.oscillators, ...this.bufferSources]
  }

  createGain(): FakeGain {
    const gain = new FakeGain(this.#now)
    this.gains.push(gain)
    return gain
  }
  createOscillator(): FakeOscillator {
    const oscillator = new FakeOscillator(this.#now)
    this.oscillators.push(oscillator)
    return oscillator
  }
  createBufferSource(): FakeBufferSource {
    const source = new FakeBufferSource()
    this.bufferSources.push(source)
    return source
  }
  createBuffer(_channels: number, length: number): BufferLike {
    const data = new Float32Array(length)
    return { getChannelData: () => data }
  }
  createBiquadFilter(): FakeFilter {
    const filter = new FakeFilter(this.#now)
    this.filters.push(filter)
    return filter
  }
  resume(): Promise<void> {
    this.resumed = true
    return Promise.resolve()
  }
  close(): Promise<void> {
    this.closed = true
    return Promise.resolve()
  }
}

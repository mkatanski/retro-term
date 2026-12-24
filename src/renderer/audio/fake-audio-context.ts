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

/** A stand-in for WebAudio that only remembers what was built, for tests in Node. */
export class FakeParam implements AudioParamLike {
  value = 0
  readonly events: { kind: string; value: number; time: number }[] = []
  setValueAtTime(value: number, time: number): void {
    this.record('set', value, time)
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.record('linear', value, time)
  }
  exponentialRampToValueAtTime(value: number, time: number): void {
    this.record('exponential', value, time)
  }
  cancelScheduledValues(time: number): void {
    this.events.push({ kind: 'cancel', value: this.value, time })
  }
  private record(kind: string, value: number, time: number): void {
    this.value = value
    this.events.push({ kind, value, time })
  }
  get peak(): number {
    return Math.max(this.value, ...this.events.map((event) => event.value))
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
  readonly gain = new FakeParam()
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
  readonly frequency = new FakeParam()
}

export class FakeBufferSource extends FakeSource implements BufferSourceLike {
  buffer: BufferLike | null = null
}

class FakeFilter extends FakeNode implements FilterLike {
  type: BiquadFilterType = 'lowpass'
  readonly frequency = new FakeParam()
  readonly Q = new FakeParam()
}

export class FakeAudioContext implements AudioContextLike {
  currentTime = 0
  readonly sampleRate = 8000
  readonly destination = new FakeNode()
  readonly oscillators: FakeOscillator[] = []
  readonly bufferSources: FakeBufferSource[] = []
  readonly gains: FakeGain[] = []
  resumed = false
  closed = false

  get sources(): FakeSource[] {
    return [...this.oscillators, ...this.bufferSources]
  }

  createGain(): FakeGain {
    const gain = new FakeGain()
    this.gains.push(gain)
    return gain
  }
  createOscillator(): FakeOscillator {
    const oscillator = new FakeOscillator()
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
    return new FakeFilter()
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

import type { AudioContextLike, AudioNodeLike, ScheduledLike } from './audio-types'

const SILENCE = 0.0001
const NOISE_SECONDS = 0.2

interface Shape {
  readonly level: number
  /** From the strike to silence. */
  readonly seconds: number
  /** Seconds from now to the strike. */
  readonly delay?: number
  /** Rise at the strike; without it the sound is there at once. */
  readonly attack?: number
}

export interface Filter {
  readonly type: BiquadFilterType
  readonly frequency: number
  /** Where it ends up, for a sound that gets duller. */
  readonly to?: number
  readonly q: number
}

export interface Tone extends Shape {
  readonly type: OscillatorType
  readonly frequency: number
  /** Where the pitch ends up, for a sweep. */
  readonly to?: number
  readonly filter?: Filter
}

export interface Burst extends Shape {
  readonly filter: Filter
}

/** Short sounds that end by themselves. */
export interface Voices {
  tone(tone: Tone): void
  /** Filtered noise, up to 0.2 s. */
  burst(burst: Burst): void
}

export function createVoices(context: AudioContextLike, into: AudioNodeLike, random: () => number): Voices {
  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * NOISE_SECONDS), context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let index = 0; index < samples.length; index += 1) samples[index] = random() * 2 - 1

  /** Plays a source through its filter and a gain that dies away, and takes everything down afterwards. */
  const play = (source: ScheduledLike, { level, seconds, delay = 0, attack = 0 }: Shape, filter?: Filter): void => {
    const start = context.currentTime + delay
    const end = start + seconds
    const envelope = context.createGain()
    if (attack > 0) {
      envelope.gain.setValueAtTime(SILENCE, start)
      envelope.gain.linearRampToValueAtTime(level, start + attack)
    } else {
      envelope.gain.setValueAtTime(level, start)
    }
    envelope.gain.exponentialRampToValueAtTime(SILENCE, end)
    envelope.connect(into)
    if (filter === undefined) {
      source.connect(envelope)
    } else {
      const shape = context.createBiquadFilter()
      shape.type = filter.type
      shape.Q.value = filter.q
      shape.frequency.setValueAtTime(filter.frequency, start)
      if (filter.to !== undefined) shape.frequency.exponentialRampToValueAtTime(filter.to, end)
      source.connect(shape)
      shape.connect(envelope)
    }
    source.start(start)
    source.stop(end)
  }

  return {
    tone({ type, frequency, to, filter, ...shape }) {
      const start = context.currentTime + (shape.delay ?? 0)
      const oscillator = context.createOscillator()
      oscillator.type = type
      oscillator.frequency.setValueAtTime(frequency, start)
      if (to !== undefined) oscillator.frequency.exponentialRampToValueAtTime(to, start + shape.seconds)
      play(oscillator, shape, filter)
    },
    burst({ filter, ...shape }) {
      const source = context.createBufferSource()
      source.buffer = noise
      play(source, shape, filter)
    },
  }
}

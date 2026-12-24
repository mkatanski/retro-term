import type { AudioContextLike, AudioNodeLike, GainLike, ScheduledLike } from './audio-types'

/** Mains frequency and its first harmonic, then the line whine of a 15.6 kHz tube: barely there. */
const HUM = [
  { frequency: 50, level: 0.014 },
  { frequency: 100, level: 0.006 },
  { frequency: 15_625, level: 0.0012 },
] as const

const MAX_CLICKS = 8
const BELL_GAP = 0.1
const SILENCE = 0.0001
/** Ramp to silence before closing, so that switching off does not pop. */
const RELEASE_SECONDS = 0.04
const CLOSE_AFTER_MS = 60
const NOISE_SECONDS = 0.2

export interface Synth {
  keyClick(): void
  bell(): void
  relay(): void
  powerDown(): void
  /** Fades out, then closes the context. */
  stop(): Promise<void>
}

interface ToneOptions {
  readonly type: OscillatorType
  readonly frequency: number
  /** Where the pitch ends up, for a sweep. */
  readonly to?: number
  readonly level: number
  readonly seconds: number
}

interface NoiseOptions {
  readonly filter: BiquadFilterType
  readonly frequency: number
  readonly q: number
  readonly level: number
  readonly seconds: number
}

export function createSynth(context: AudioContextLike, random: () => number): Synth {
  const master = context.createGain()
  master.gain.value = 1
  master.connect(context.destination)

  const hum = context.createGain()
  hum.gain.setValueAtTime(0, context.currentTime)
  hum.gain.linearRampToValueAtTime(1, context.currentTime + 0.3)
  hum.connect(master)
  for (const { frequency, level } of HUM) {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.value = level
    oscillator.connect(gain)
    gain.connect(hum)
    oscillator.start(context.currentTime)
  }

  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * NOISE_SECONDS), context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let index = 0; index < samples.length; index += 1) samples[index] = random() * 2 - 1

  /** Plays a source through a gain that dies away, and takes both down afterwards. */
  const play = (source: ScheduledLike, into: AudioNodeLike, envelope: GainLike, level: number, seconds: number): void => {
    const now = context.currentTime
    envelope.gain.setValueAtTime(level, now)
    envelope.gain.exponentialRampToValueAtTime(SILENCE, now + seconds)
    source.connect(into)
    envelope.connect(master)
    source.start(now)
    source.stop(now + seconds)
  }

  const tone = ({ type, frequency, to, level, seconds }: ToneOptions): void => {
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, context.currentTime)
    if (to !== undefined) oscillator.frequency.exponentialRampToValueAtTime(to, context.currentTime + seconds)
    play(oscillator, envelope, envelope, level, seconds)
  }

  const burst = ({ filter, frequency, q, level, seconds }: NoiseOptions): void => {
    const source = context.createBufferSource()
    const shape = context.createBiquadFilter()
    const envelope = context.createGain()
    source.buffer = noise
    shape.type = filter
    shape.frequency.value = frequency
    shape.Q.value = q
    shape.connect(envelope)
    play(source, shape, envelope, level, seconds)
  }

  let clickEnds: readonly number[] = []
  let lastBell = Number.NEGATIVE_INFINITY

  return {
    keyClick() {
      const now = context.currentTime
      clickEnds = clickEnds.filter((end) => end > now)
      if (clickEnds.length >= MAX_CLICKS) return
      const seconds = 0.018 + random() * 0.014
      clickEnds = [...clickEnds, now + seconds]
      burst({ filter: 'bandpass', frequency: 1600 + random() * 2000, q: 1.4, level: 0.07 + random() * 0.05, seconds })
    },
    bell() {
      const now = context.currentTime
      if (now - lastBell < BELL_GAP) return
      lastBell = now
      tone({ type: 'sine', frequency: 880, level: 0.12, seconds: 0.3 })
      tone({ type: 'sine', frequency: 2430, level: 0.04, seconds: 0.18 })
    },
    relay() {
      burst({ filter: 'bandpass', frequency: 2200, q: 0.8, level: 0.18, seconds: 0.02 })
      tone({ type: 'triangle', frequency: 140, to: 70, level: 0.22, seconds: 0.09 })
    },
    powerDown() {
      hum.gain.cancelScheduledValues(context.currentTime)
      hum.gain.linearRampToValueAtTime(0, context.currentTime + 0.3)
      tone({ type: 'sine', frequency: 170, to: 35, level: 0.3, seconds: 0.45 })
    },
    async stop() {
      const now = context.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(master.gain.value, now)
      master.gain.linearRampToValueAtTime(0, now + RELEASE_SECONDS)
      await new Promise((resolve) => setTimeout(resolve, CLOSE_AFTER_MS))
      await context.close()
    },
  }
}

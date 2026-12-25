import type { AudioContextLike } from './audio-types'
import { createHum, glide } from './hum'
import { masterGain } from './loudness'
import { createVoices } from './voices'

const MAX_CLICKS = 8
const BELL_GAP = 0.1
/** Calls that arrive together are one call to the ear (CALL-03). */
const CHIME_GAP = 2
const PING_GAP = 0.2
/** Fast for a knob, slow enough not to click. */
const VOLUME_SECONDS = 0.02
/** Ramp to silence before closing, so that switching off does not pop. */
const RELEASE_SECONDS = 0.04
const CLOSE_AFTER_MS = 60

/** To the last trace; it is heard for about 1.2 s of them. */
const THUMP_SECONDS = 1.9
/** The two bars of the gong, a third apart, and when they are struck. */
const CHIME_NOTES = [{ frequency: 659.26, delay: 0 }, { frequency: 523.25, delay: 0.34 }] as const
/** Overtones of a struck metal bar; the higher ones are gone sooner. */
const BAR_PARTIALS = [
  { ratio: 1, level: 0.075, seconds: 1.4 },
  // No bar is perfectly even: it beats slowly against itself.
  { ratio: 1.004, level: 0.02, seconds: 1.4 },
  { ratio: 2.76, level: 0.018, seconds: 0.45 },
  { ratio: 5.4, level: 0.006, seconds: 0.14 },
] as const

/** How loud things are, each 0..1 as in the settings. */
export interface AudioLevels {
  readonly volume: number
  /** Share of the mains hum. */
  readonly hum: number
  readonly keyClicks: boolean
}

export interface Synth {
  setLevels(levels: AudioLevels): void
  setLoad(load: number): void
  keyClick(): void
  bell(): void
  relay(): void
  powerDown(): void
  thump(): void
  chime(): void
  ping(): void
  /** Fades out, then closes the context. */
  stop(): Promise<void>
}

/** Says yes at most once in so many seconds. */
function atMostEvery(seconds: number, context: AudioContextLike): () => boolean {
  let last = Number.NEGATIVE_INFINITY
  return () => {
    if (context.currentTime - last < seconds) return false
    last = context.currentTime
    return true
  }
}

export function createSynth(context: AudioContextLike, random: () => number, start: AudioLevels & { readonly load: number }): Synth {
  const master = context.createGain()
  master.gain.value = masterGain(start.volume)
  master.connect(context.destination)
  const hum = createHum(context, master, start)
  const voices = createVoices(context, master, random)

  let levels: AudioLevels = start
  let load = start.load
  let clickEnds: readonly number[] = []
  const mayRing = atMostEvery(BELL_GAP, context)
  const mayChime = atMostEvery(CHIME_GAP, context)
  const mayPing = atMostEvery(PING_GAP, context)

  return {
    setLevels(next) {
      if (next.volume !== levels.volume) glide(master.gain, masterGain(next.volume), context.currentTime, VOLUME_SECONDS)
      if (next.hum !== levels.hum) hum.setLevel(next.hum)
      levels = next
    },
    setLoad(next) {
      if (next !== load) hum.setLoad(next)
      load = next
    },
    keyClick() {
      if (!levels.keyClicks) return
      const now = context.currentTime
      clickEnds = clickEnds.filter((end) => end > now)
      if (clickEnds.length >= MAX_CLICKS) return
      const seconds = 0.018 + random() * 0.014
      clickEnds = [...clickEnds, now + seconds]
      voices.burst({ filter: { type: 'bandpass', frequency: 1600 + random() * 2000, q: 1.4 }, level: 0.07 + random() * 0.05, seconds })
    },
    bell() {
      if (!mayRing()) return
      voices.tone({ type: 'sine', frequency: 880, level: 0.12, seconds: 0.3 })
      voices.tone({ type: 'sine', frequency: 2430, level: 0.04, seconds: 0.18 })
    },
    relay() {
      voices.burst({ filter: { type: 'bandpass', frequency: 2200, q: 0.8 }, level: 0.18, seconds: 0.02 })
      voices.tone({ type: 'triangle', frequency: 140, to: 70, level: 0.22, seconds: 0.09 })
    },
    powerDown() {
      hum.fade()
      voices.tone({ type: 'sine', frequency: 170, to: 35, level: 0.3, seconds: 0.45 })
    },
    thump() {
      // The contactor, the coil jumping in its mounts, then iron buzzing at twice the mains until the current is gone.
      voices.burst({ filter: { type: 'bandpass', frequency: 1300, q: 0.8 }, level: 0.16, seconds: 0.03 })
      voices.tone({ type: 'sine', frequency: 92, to: 44, level: 0.3, seconds: 0.26 })
      voices.tone({ type: 'sine', frequency: 50, level: 0.16, seconds: THUMP_SECONDS, attack: 0.006 })
      voices.tone({
        type: 'sawtooth', frequency: 100, level: 0.2, seconds: THUMP_SECONDS, attack: 0.006,
        filter: { type: 'lowpass', frequency: 1800, to: 130, q: 0.9 },
      })
    },
    chime() {
      if (!mayChime()) return
      for (const { frequency, delay } of CHIME_NOTES) {
        // A plunger strikes the bar.
        voices.burst({ filter: { type: 'bandpass', frequency: 1100, q: 1 }, level: 0.03, seconds: 0.012, delay })
        for (const { ratio, level, seconds } of BAR_PARTIALS) {
          voices.tone({ type: 'sine', frequency: frequency * ratio, level, seconds, delay, attack: 0.004 })
        }
      }
    },
    ping() {
      if (mayPing()) voices.tone({ type: 'sine', frequency: 1244.5, level: 0.006, seconds: 0.5, attack: 0.01 })
    },
    async stop() {
      const now = context.currentTime
      const { value } = master.gain
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(value, now)
      master.gain.linearRampToValueAtTime(0, now + RELEASE_SECONDS)
      await new Promise((resolve) => setTimeout(resolve, CLOSE_AFTER_MS))
      await context.close()
    },
  }
}

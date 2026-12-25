import type { AudioContextLike, AudioNodeLike, AudioParamLike } from './audio-types'
import { humCutoff, humGain, strainGain } from './loudness'

/** Mains frequency and its first harmonic, then the line whine of a 15.6 kHz tube: barely there. */
const TONES = [
  { frequency: 50, level: 0.014 },
  { frequency: 100, level: 0.006 },
  { frequency: 15_625, level: 0.0012 },
] as const
/** Iron plates are pulled twice in a cycle, and rattle: full of harmonics, which the filter holds back. */
const BUZZ = { frequency: 100, level: 0.004 } as const

const FADE_SECONDS = 0.1
/** Fast for a knob, slow enough not to click. */
const KNOB_SECONDS = 0.03
/** Time constant with which nine tenths of the way take 2 s, like the picture. */
const LOAD_SECONDS = 2 / Math.LN10

/** Turns a parameter towards a new value from wherever it is now: a jump would click. */
export function glide(param: AudioParamLike, value: number, now: number, seconds: number): void {
  param.cancelScheduledValues(now)
  param.setTargetAtTime(value, now, seconds)
}

export interface Hum {
  setLevel(hum: number): void
  setLoad(load: number): void
  /** For good. */
  fade(): void
}

export function createHum(context: AudioContextLike, into: AudioNodeLike, start: { readonly hum: number; readonly load: number }): Hum {
  const strain = context.createGain()
  const level = context.createGain()
  const rattle = context.createBiquadFilter()
  strain.gain.value = strainGain(start.load)
  strain.connect(level)
  level.gain.value = 0
  level.connect(into)
  rattle.type = 'lowpass'
  rattle.frequency.value = humCutoff(start.load)
  rattle.Q.value = 0.7

  const sound = (type: OscillatorType, tone: { readonly frequency: number; readonly level: number }, through?: AudioNodeLike): void => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = type
    oscillator.frequency.value = tone.frequency
    gain.gain.value = tone.level
    oscillator.connect(through ?? gain)
    through?.connect(gain)
    gain.connect(strain)
    oscillator.start(context.currentTime)
  }
  for (const tone of TONES) sound('sine', tone)
  sound('sawtooth', BUZZ, rattle)
  glide(level.gain, humGain(start.hum), context.currentTime, FADE_SECONDS)

  let faded = false

  return {
    setLevel(hum) {
      if (!faded) glide(level.gain, humGain(hum), context.currentTime, KNOB_SECONDS)
    },
    setLoad(load) {
      glide(strain.gain, strainGain(load), context.currentTime, LOAD_SECONDS)
      glide(rattle.frequency, humCutoff(load), context.currentTime, LOAD_SECONDS)
    },
    fade() {
      faded = true
      glide(level.gain, 0, context.currentTime, FADE_SECONDS)
    },
  }
}

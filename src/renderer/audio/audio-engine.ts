import { DEFAULT_SETTINGS } from '@shared/settings'
import type { AudioContextLike } from './audio-types'
import { createSynth, type AudioLevels, type Synth } from './synth'

export type { AudioLevels } from './synth'

export interface AudioEngineOptions {
  readonly createContext?: () => AudioContextLike
  readonly random?: () => number
}

export interface AudioEngine {
  /** Off means no AudioContext at all (SOUND-01). */
  setEnabled(on: boolean): Promise<void>
  /** Remembered while the sound is off, like the load. */
  setLevels(levels: AudioLevels): void
  /** Load of the machine, 0..1: the hum strains with it (LOAD-03). Null for no reaction to it. */
  setLoad(load: number | null): void
  keyClick(): void
  bell(): void
  relay(): void
  powerDown(): void
  /** The degauss coil. */
  thump(): void
  /** A call: two notes, once in 2 s however often it is asked for (CALL-03). */
  chime(): void
  /** An echo on the radar, barely audible. */
  ping(): void
  dispose(): void
  readonly contextsCreated: number
}

export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
  const createContext = options.createContext ?? ((): AudioContextLike => new AudioContext({ latencyHint: 'interactive' }))
  const random = options.random ?? Math.random
  let synth: Synth | null = null
  let created = 0
  let disposed = false
  const { volume, hum, keyClicks } = DEFAULT_SETTINGS
  let levels: AudioLevels = { volume, hum, keyClicks }
  let load = 0

  const enable = async (): Promise<void> => {
    if (synth !== null || disposed) return
    try {
      const context = createContext()
      created += 1
      synth = createSynth(context, random, { ...levels, load })
      await context.resume()
    } catch (error) {
      // A machine without sound must still give a working terminal.
      console.warn('Sound is unavailable', error)
    }
  }

  const disable = async (): Promise<void> => {
    const current = synth
    synth = null
    await current?.stop()
  }

  return {
    setEnabled: (on) => (on ? enable() : disable()),
    setLevels({ volume, hum, keyClicks }) {
      levels = { volume, hum, keyClicks }
      synth?.setLevels(levels)
    },
    setLoad(value) {
      load = value ?? 0
      synth?.setLoad(load)
    },
    keyClick: () => synth?.keyClick(),
    bell: () => synth?.bell(),
    relay: () => synth?.relay(),
    powerDown: () => synth?.powerDown(),
    thump: () => synth?.thump(),
    chime: () => synth?.chime(),
    ping: () => synth?.ping(),
    dispose() {
      disposed = true
      void disable()
    },
    get contextsCreated() {
      return created
    },
  }
}

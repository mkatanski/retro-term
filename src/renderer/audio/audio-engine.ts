import type { AudioContextLike } from './audio-types'
import { createSynth, type Synth } from './synth'

export interface AudioEngineOptions {
  readonly createContext?: () => AudioContextLike
  readonly random?: () => number
}

export interface AudioEngine {
  /** Off means no AudioContext at all (SOUND-01). */
  setEnabled(on: boolean): Promise<void>
  keyClick(): void
  bell(): void
  relay(): void
  powerDown(): void
  dispose(): void
  readonly contextsCreated: number
}

export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
  const createContext = options.createContext ?? ((): AudioContextLike => new AudioContext({ latencyHint: 'interactive' }))
  const random = options.random ?? Math.random
  let synth: Synth | null = null
  let created = 0
  let disposed = false

  const enable = async (): Promise<void> => {
    if (synth !== null || disposed) return
    try {
      const context = createContext()
      created += 1
      synth = createSynth(context, random)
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
    keyClick: () => synth?.keyClick(),
    bell: () => synth?.bell(),
    relay: () => synth?.relay(),
    powerDown: () => synth?.powerDown(),
    dispose() {
      disposed = true
      void disable()
    },
    get contextsCreated() {
      return created
    },
  }
}

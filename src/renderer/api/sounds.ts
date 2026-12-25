import type { ApiSound } from '@shared/api'
import type { AudioEngine } from '../audio'

/** Seconds between two of the same: they last longer than that, and a program may ask 240 times a second. */
const GAPS: Readonly<Record<ApiSound, number>> = { click: 0.035, relay: 0.1, bell: 0.1, chime: 2, thump: 1, ping: 0.2 }

export type Voices = Pick<AudioEngine, 'keyClick' | 'relay' | 'bell' | 'chime' | 'thump' | 'ping'>

/** Plays a sound for a program. False when the last one of its kind is still too fresh. */
export function createSounds(voices: Voices): (sound: ApiSound, t: number) => boolean {
  const playedAt = new Map<ApiSound, number>()
  const play: Readonly<Record<ApiSound, () => void>> = {
    click: () => { voices.keyClick() },
    relay: () => { voices.relay() },
    bell: () => { voices.bell() },
    chime: () => { voices.chime() },
    thump: () => { voices.thump() },
    ping: () => { voices.ping() },
  }

  return (sound, t) => {
    if (t < (playedAt.get(sound) ?? Number.NEGATIVE_INFINITY) + GAPS[sound]) return false
    playedAt.set(sound, t)
    play[sound]()
    return true
  }
}

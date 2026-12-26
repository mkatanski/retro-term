import { MAX_CHANNELS } from '@shared/commands'
import type { ChannelState } from '../contracts/signal'

/** One whole blink of a calling channel; slower than 1 Hz (CHAN-08). */
export const BLINK_SECONDS = 1.3
const HALF = BLINK_SECONDS / 2
const OPEN = 0.35
const BUSY = 0.65
const BRIGHT = 1

/** What the lamps around the channel switch tell. */
export interface LampScene {
  readonly open: readonly number[]
  readonly shown: number
  /** With progress (TERM-15). */
  readonly busy: readonly number[]
  readonly calling: readonly number[]
  /** When the first of the channels calling now began: all blink in step with it. */
  readonly callingSince: number
}

const halvesSince = ({ callingSince }: LampScene, t: number): number => Math.max(0, Math.floor((t - callingSince) / HALF))

export function channelLamps(scene: LampScene, t: number, reducedMotion: boolean): ChannelState {
  const { open, shown, busy, calling } = scene
  const blink = reducedMotion || halvesSince(scene, t) % 2 === 0 ? BRIGHT : OPEN
  const light = (number: number): number => {
    if (calling.includes(number)) return blink
    if (number === shown) return BRIGHT
    if (!open.includes(number)) return 0
    return busy.includes(number) ? BUSY : OPEN
  }
  return { active: shown, lamps: Array.from({ length: MAX_CHANNELS }, (_, index) => light(index + 1)) }
}

/** When the lamps change on their own; Infinity for never. */
export function nextBlink(scene: LampScene, t: number, reducedMotion: boolean): number {
  if (reducedMotion || scene.calling.length === 0) return Number.POSITIVE_INFINITY
  return scene.callingSince + (halvesSince(scene, t) + 1) * HALF
}

import { MAX_CHANNELS } from '@shared/commands'
import type { ChannelState } from '../../contracts/signal'
import type { ChassisLayout, Circle } from '../layout'

/** What a lamp at the channel switch says. A call outranks the rest, because its lamp blinks. */
export type ChannelLampState = 'free' | 'open' | 'shown' | 'calling'

/** Radius in reference px within which a click means the lamp: far more than the drawn 2.6. */
const TARGET_RADIUS = 10

export function channelLampStates({ active, lamps }: ChannelState, calling: readonly number[]): readonly ChannelLampState[] {
  return Array.from({ length: MAX_CHANNELS }, (_, index): ChannelLampState => {
    if (calling.includes(index + 1)) return 'calling'
    if (index + 1 === active) return 'shown'
    return (lamps[index] ?? 0) > 0 ? 'open' : 'free'
  })
}

/** Numbers of the channels in a state that `matches` accepts. */
const numbersOf = (states: readonly ChannelLampState[], matches: (state: ChannelLampState) => boolean): readonly number[] =>
  states.flatMap((state, index) => (matches(state) ? [index + 1] : []))

export const openChannels = (states: readonly ChannelLampState[]): readonly number[] => numbersOf(states, (state) => state !== 'free')

/** The whole switch in words, for a screen reader. */
export function channelText(active: number, states: readonly ChannelLampState[]): string {
  const calling = numbersOf(states, (state) => state === 'calling')
  const calls = calling.length === 0 ? '' : `, calling: ${calling.join(', ')}`
  return `Channel ${active}, open: ${openChannels(states).join(', ')}${calls}`
}

export const channelTargets = ({ channelLamps, scale }: ChassisLayout): readonly Circle[] =>
  channelLamps.map(({ cx, cy }) => ({ cx, cy, radius: TARGET_RADIUS * scale }))

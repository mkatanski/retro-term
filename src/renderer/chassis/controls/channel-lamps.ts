import { MAX_CHANNELS } from '@shared/commands'
import type { ChannelState } from '../../contracts/signal'

/** What a lamp at the channel switch says. A call outranks the rest, because its lamp blinks. */
export type ChannelLampState = 'free' | 'open' | 'busy' | 'shown' | 'calling'

/** Numbers of the channels of which the light alone does not tell enough. */
export interface ChannelNews {
  readonly calling: readonly number[]
  /** A program reports progress there (TERM-15). */
  readonly busy: readonly number[]
}

export function channelLampStates({ active, lamps }: ChannelState, { calling, busy }: ChannelNews): readonly ChannelLampState[] {
  return Array.from({ length: MAX_CHANNELS }, (_, index): ChannelLampState => {
    if (calling.includes(index + 1)) return 'calling'
    if (index + 1 === active) return 'shown'
    if (busy.includes(index + 1)) return 'busy'
    return (lamps[index] ?? 0) > 0 ? 'open' : 'free'
  })
}

/** Numbers of the channels in a state that `matches` accepts. */
const numbersOf = (states: readonly ChannelLampState[], matches: (state: ChannelLampState) => boolean): readonly number[] =>
  states.flatMap((state, index) => (matches(state) ? [index + 1] : []))

export const openChannels = (states: readonly ChannelLampState[]): readonly number[] => numbersOf(states, (state) => state !== 'free')

/** The whole switch in words, for a screen reader. */
export function channelText(active: number, states: readonly ChannelLampState[]): string {
  const list = (wanted: ChannelLampState): string => {
    const numbers = numbersOf(states, (state) => state === wanted)
    return numbers.length === 0 ? '' : `, ${wanted}: ${numbers.join(', ')}`
  }
  return `Channel ${active}, open: ${openChannels(states).join(', ')}${list('busy')}${list('calling')}`
}


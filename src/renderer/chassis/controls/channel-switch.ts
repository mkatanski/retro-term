import { MAX_CHANNELS } from '@shared/commands'
import type { ChannelState } from '../../contracts/signal'
import { channelLampStates, channelText, openChannels, type ChannelNews } from './channel-lamps'
import { setAttribute } from './dom'
import { createRotarySwitch, type RotarySwitch, type StepDirection, type StepKind } from './rotary-switch'

export interface ChannelSwitch extends RotarySwitch {
  show(channels: ChannelState, news: ChannelNews): void
}

export interface ChannelSwitchOptions {
  /** To the next or previous open channel. */
  readonly onStep: (direction: StepDirection, kind: StepKind) => void
  readonly onChannel: (number: number) => void
  readonly onRelease: () => void
}

/** The switch does not know where the next open channel is, it only says which way it was turned. */
export function createChannelSwitch(document: Document, { onStep, onChannel, onRelease }: ChannelSwitchOptions): ChannelSwitch {
  let active = 1
  let open: readonly number[] = []
  const rotary = createRotarySwitch(document, {
    label: 'Channel',
    lamps: Array.from({ length: MAX_CHANNELS }, (_, index) => `channel-${index + 1}`),
    onStep,
    onPosition: (position) => { onChannel(position + 1) },
    ends: () => {
      const [first, last] = [open[0], open.at(-1)]
      return first === undefined || last === undefined ? null : { first: first - 1, last: last - 1 }
    },
    onRelease,
  })

  return {
    ...rotary,
    show(channels, news) {
      const states = channelLampStates(channels, news)
      active = channels.active
      open = openChannels(states)
      setAttribute(rotary.element, 'aria-valuenow', String(active))
      setAttribute(rotary.element, 'aria-valuetext', channelText(active, states))
      rotary.lamps.forEach((lamp, index) => {
        const state = states[index] ?? 'free'
        setAttribute(lamp, 'data-state', state)
        setAttribute(lamp, 'aria-label', `Channel ${index + 1}: ${state}`)
      })
    },
  }
}

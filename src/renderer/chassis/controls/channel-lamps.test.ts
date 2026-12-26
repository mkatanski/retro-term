import { describe, expect, it } from 'vitest'
import { ONE_CHANNEL } from '../../contracts/signal'
import { channelLampStates, channelText, openChannels } from './channel-lamps'

const DARK = 0
const DIM = 0.3
const BRIGHT = 1
const NOTHING = { calling: [], busy: [] }

describe('channelLampStates (CHAN-08)', () => {
  it('names what each lamp says: free, open, shown, calling', () => {
    const lamps = [DIM, BRIGHT, DARK, DARK, BRIGHT, DARK, DARK, DARK]
    expect(channelLampStates({ active: 2, lamps }, { calling: [5], busy: [] })).toEqual(['open', 'shown', 'free', 'free', 'calling', 'free', 'free', 'free'])
  })

  it('keeps a calling channel calling while its lamp blinks off', () => {
    const lamps = [BRIGHT, DARK, DARK, DARK, DARK, DARK, DARK, DARK]
    expect(channelLampStates({ active: 1, lamps }, { calling: [3], busy: [] })[2]).toBe('calling')
  })

  it('says calling for the shown channel too, when nobody is looking at it', () => {
    expect(channelLampStates({ active: 1, lamps: [BRIGHT] }, { calling: [1], busy: [] })[0]).toBe('calling')
  })

  it('always has eight entries and shows the active one even if its lamp is dark', () => {
    expect(channelLampStates({ active: 8, lamps: [] }, NOTHING)).toEqual(['free', 'free', 'free', 'free', 'free', 'free', 'free', 'shown'])
    expect(channelLampStates(ONE_CHANNEL, NOTHING)[0]).toBe('shown')
  })

  it('TERM-15 names a channel with progress, unless it is shown or calls', () => {
    const lamps = [BRIGHT, DIM, DIM, DIM, DARK, DARK, DARK, DARK]
    expect(channelLampStates({ active: 1, lamps }, { calling: [3], busy: [1, 2, 3] })).toEqual(['shown', 'busy', 'calling', 'open', 'free', 'free', 'free', 'free'])
  })
})

describe('openChannels', () => {
  it('lists every number that is not free', () => {
    expect(openChannels(['open', 'shown', 'free', 'free', 'calling', 'free', 'free', 'free'])).toEqual([1, 2, 5])
  })
})

describe('channelText (CHAN-08)', () => {
  it('tells the shown, the open and the calling channels', () => {
    expect(channelText(2, ['open', 'shown', 'free', 'free', 'calling', 'free', 'free', 'free'])).toBe('Channel 2, open: 1, 2, 5, calling: 5')
  })

  it('TERM-15 tells the busy channels, which are open, too', () => {
    expect(channelText(1, ['shown', 'busy', 'calling', 'open', 'free', 'free', 'free', 'free'])).toBe('Channel 1, open: 1, 2, 3, 4, busy: 2, calling: 3')
  })

  it('leaves calls out when there are none', () => {
    expect(channelText(1, ['shown', 'free', 'free', 'free', 'free', 'free', 'free', 'free'])).toBe('Channel 1, open: 1')
  })
})

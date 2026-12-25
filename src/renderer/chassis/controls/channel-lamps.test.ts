import { describe, expect, it } from 'vitest'
import { ONE_CHANNEL } from '../../contracts/signal'
import { channelLampStates, channelText, openChannels } from './channel-lamps'

const DARK = 0
const DIM = 0.3
const BRIGHT = 1

describe('channelLampStates (CHAN-08)', () => {
  it('names what each lamp says: free, open, shown, calling', () => {
    const lamps = [DIM, BRIGHT, DARK, DARK, BRIGHT, DARK, DARK, DARK]
    expect(channelLampStates({ active: 2, lamps }, [5])).toEqual(['open', 'shown', 'free', 'free', 'calling', 'free', 'free', 'free'])
  })

  it('keeps a calling channel calling while its lamp blinks off', () => {
    const lamps = [BRIGHT, DARK, DARK, DARK, DARK, DARK, DARK, DARK]
    expect(channelLampStates({ active: 1, lamps }, [3])[2]).toBe('calling')
  })

  it('says calling for the shown channel too, when nobody is looking at it', () => {
    expect(channelLampStates({ active: 1, lamps: [BRIGHT] }, [1])[0]).toBe('calling')
  })

  it('always has eight entries and shows the active one even if its lamp is dark', () => {
    expect(channelLampStates({ active: 8, lamps: [] }, [])).toEqual(['free', 'free', 'free', 'free', 'free', 'free', 'free', 'shown'])
    expect(channelLampStates(ONE_CHANNEL, [])[0]).toBe('shown')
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

  it('leaves calls out when there are none', () => {
    expect(channelText(1, ['shown', 'free', 'free', 'free', 'free', 'free', 'free', 'free'])).toBe('Channel 1, open: 1')
  })
})

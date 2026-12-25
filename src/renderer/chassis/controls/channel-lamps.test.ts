import { describe, expect, it } from 'vitest'
import { ONE_CHANNEL } from '../../contracts/signal'
import { computeLayout, type Circle, type Rect } from '../layout'
import { channelLampStates, channelText, channelTargets, openChannels } from './channel-lamps'
import { squareAround } from './lamps'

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

describe.each([
  { width: 720, height: 520 },
  { width: 1283, height: 861 },
  { width: 2560, height: 700 },
  { width: 760, height: 1400 },
  { width: 3840, height: 2160 },
])('channelTargets at $width x $height (CHAN-08)', (size) => {
  const layout = computeLayout(size)
  const targets = channelTargets(layout)
  const apart = (a: Circle, b: Circle): number => Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.radius - b.radius
  const overlaps = (a: Rect, b: Rect): boolean =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

  it('are centred on the lamps and large enough to hit', () => {
    expect(targets).toHaveLength(8)
    targets.forEach((target, index) => {
      expect(target.cx).toBe(layout.channelLamps[index]?.cx)
      expect(target.cy).toBe(layout.channelLamps[index]?.cy)
      expect(target.radius * 2).toBeGreaterThanOrEqual(12)
    })
  })

  it('never overlap each other, another control, or the glass', () => {
    targets.forEach((target, index) => {
      for (const other of targets.slice(index + 1)) expect(apart(target, other)).toBeGreaterThan(0)
      for (const other of [...layout.buttons, layout.speaker, layout.recess]) expect(overlaps(squareAround(target), other)).toBe(false)
    })
  })

  it('leave the knob its own face', () => {
    for (const target of targets) expect(apart(target, { ...layout.channelKnob, radius: 0 })).toBeGreaterThan(layout.channelKnob.radius * 0.9)
  })
})

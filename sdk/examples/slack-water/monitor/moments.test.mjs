import { describe, expect, it } from 'vitest'
import { quiet, ship } from '../testing/worlds.mjs'
import { sweep } from '../harbour/world.mjs'
import { createMonitor, named } from '../testing/monitors.mjs'
import { GOODBYE, momentsOf } from './moments.mjs'

const K = ship('K')
/** What is asked for when this has happened; each call has been read by the app. */
const askedFor = (...events) => askedWith(events.filter(({ type }) => type === 'warning'), ...events)
/** The same while these warnings are on the screen, the most urgent first. */
function askedWith(warnings, ...events) {
  const { tell, calls } = createMonitor()
  for (const [method, params] of momentsOf(events, warnings)) tell(method, params)
  return { sounds: named(calls, 'sound.play').map(({ name }) => name), effects: named(calls, 'effect.play').map(({ name }) => name), glass: named(calls, 'osd.show') }
}
const near = (ships, miles) => ({ type: 'warning', kind: 'near', ships, in: 3, miles, aground: false })
const collision = (ships) => ({ type: 'warning', kind: 'incident', ships, in: 3, miles: undefined, aground: false })

describe('SW-43 sounds', () => {
  it.each([
    ['ping', { type: 'contact', ship: K }], ['ping', { type: 'leaving', ship: K }], ['relay', { type: 'order', ship: K, course: 90 }], ['bell', near(['K', 'M'], 0.7)],
    ['thump', { type: 'incident', ships: ['K', 'M'], names: [], aground: false }], ['chime', { type: 'end', over: 'DONE' }],
  ])('has a %s for %j', (sound, event) => {
    expect(askedFor(event).sounds).toEqual([sound])
  })

  it('has none for anything else, and each once in a sweep', () => {
    const silent = ['silence', 'horn', 'near', 'handled', 'strayed', 'nothing'].map((type) => ({ type, ship: K, ships: ['K', 'M'], miles: 0.8 }))
    expect(askedFor(...silent).sounds).toEqual([])
    expect(askedFor().sounds).toEqual([])
    expect(askedFor({ type: 'order', ship: K }, { type: 'order', ship: ship('M') }, { type: 'contact', ship: K }).sounds).toEqual(['relay', 'ping'])
  })
})

describe('SW-43 the echo that does not answer', () => {
  it('SW-17 comes without a ping', () => {
    const world = quiet([ship('K')], { echo: { x: 0, y: 12, course: 180, from: 5, until: 30, isSeen: true }, sweep: 4 })
    const { events, world: next } = sweep(world)
    expect(next.sweep).toBe(5)
    expect(askedFor(...events)).toEqual({ sounds: [], effects: [], glass: [] })
  })
})

describe('SW-43 the warning on the glass', () => {
  it('says who and how close, with the words and numbers of the text', () => {
    // Rounded down, so that no distance reads as one that would be safe.
    expect(askedFor(near(['K', 'M'], 0.79)).glass).toEqual([{ label: 'K AND M', value: '0.7 MILES' }])
    expect(askedFor(collision(['K', 'M'])).glass).toEqual([{ label: 'K AND M', value: 'COLLIDE' }])
    expect(askedFor({ ...collision(['K']), aground: true }).glass).toEqual([{ label: 'K', value: 'RUNS AGROUND' }])
  })

  it('comes once for each, the most urgent last, because the last one stays', () => {
    const { glass, sounds } = askedFor(collision(['K', 'M']), near(['T', 'B'], 0.8))
    expect(glass).toEqual([{ label: 'ALSO T AND B' }, { label: 'K AND M', value: 'COLLIDE' }])
    expect(sounds).toEqual(['bell'])
  })

  it('SW-41 says no more of a warning than the text while a worse one is there', () => {
    expect(askedWith([collision(['K', 'M']), near(['T', 'B'], 0.8)], near(['T', 'B'], 0.8)).glass).toEqual([{ label: 'ALSO T AND B' }])
    // The same two may pass and collide.
    expect(askedWith([collision(['K', 'M']), near(['K', 'M'], 0.8)], near(['K', 'M'], 0.8)).glass).toEqual([{ label: 'ALSO K AND M' }])
  })
})

describe('SW-43 the picture', () => {
  it('tears at a near miss, rolls at an incident, and at nothing else', () => {
    expect(askedFor({ type: 'near', ships: ['K', 'M'], miles: 0.8 }).effects).toEqual(['glitch'])
    expect(askedFor({ type: 'incident', ships: ['K'], names: [], aground: true }).effects).toEqual(['roll'])
    const others = ['order', 'silence', 'horn', 'handled', 'strayed', 'nothing', 'contact', 'leaving'].map((type) => ({ type, ship: K }))
    expect(askedFor(...others, near(['K', 'M'], 0.7)).effects).toEqual([])
  })
})

describe('SW-43 the coil', () => {
  it('SW-48 is used at the end of a watch, and at the end of the game', () => {
    expect(askedFor({ type: 'end', over: 'RELIEVED' }).effects).toEqual(['degauss'])
    expect(GOODBYE).toEqual(['effect.play', { name: 'degauss' }])
  })
})

import { describe, expect, it } from 'vitest'
import type { AppleEvent, AppleReply, NativeAddon } from '../native/native-addon'
import { receiveAppleEvents } from './apple-events'
import { EVENTS } from './dictionary'
import { event } from './testing'

function fakeAddon(): Pick<NativeAddon, 'listen' | 'answer'> & { send: (event: AppleEvent) => void; kinds: readonly string[]; answers: [number, AppleReply][] } {
  let listener: (event: AppleEvent) => void = () => undefined
  const addon = {
    kinds: [] as readonly string[],
    answers: [] as [number, AppleReply][],
    listen(kinds: readonly string[], next: (event: AppleEvent) => void) {
      addon.kinds = kinds
      listener = next
    },
    answer(ticket: number, reply: AppleReply) {
      addon.answers.push([ticket, reply])
      return true
    },
    send: (next: AppleEvent) => { listener(next) },
  }
  return addon
}
const settle = async (): Promise<void> => { for (let n = 0; n < 5; n += 1) await Promise.resolve() }

describe('SCRIPT-01 receiveAppleEvents', () => {
  it('does without an addon', () => {
    const events = receiveAppleEvents(null)
    expect(events.isThere).toBe(false)
    expect(() => { events.serve(() => Promise.resolve({ value: null })) }).not.toThrow()
  })

  it('takes every event of the dictionary, so that Cocoa answers none', () => {
    const addon = fakeAddon()
    expect(receiveAppleEvents(addon).isThere).toBe(true)
    expect(addon.kinds).toEqual(Object.values(EVENTS))
  })

  it('keeps those that come before anybody is there: a script may be what has started the app', async () => {
    const addon = fakeAddon()
    const events = receiveAppleEvents(addon)
    const early = event(EVENTS.count)
    addon.send(early)
    await settle()
    expect(addon.answers).toEqual([])
    events.serve(({ kind }) => Promise.resolve({ value: kind }))
    await settle()
    const late = event(EVENTS.get)
    addon.send(late)
    await settle()
    expect(addon.answers).toEqual([[early.ticket, { value: EVENTS.count }], [late.ticket, { value: EVENTS.get }]])
  })

  it('NFR-09 keeps only so many', async () => {
    const addon = fakeAddon()
    receiveAppleEvents(addon)
    for (let n = 0; n < 100; n += 1) addon.send(event(EVENTS.count))
    await settle()
    expect(addon.answers.length).toBeGreaterThan(50)
    expect(addon.answers.every(([, reply]) => 'error' in reply)).toBe(true)
  })
})

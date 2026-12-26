import { describe, expect, it } from 'vitest'
import { LightRecord } from './light-record'
import type { Exhibit } from './placed'
import { Reveal } from './reveal'
import { StandIns } from './stand-ins'
import { FakeBitmap } from './testing'

function exhibit(placedAt: number, { lost = false, decoded = true } = {}): Exhibit & { readonly isDisposed: boolean } {
  let isDisposed = false
  const image = { id: 1, width: 10, height: 10, bitmap: decoded && !lost ? new FakeBitmap(10, 10) : null, lost, retain: () => undefined, release: () => undefined }
  return {
    request: { image, source: null, z: 0, name: null, frame: { cols: 1, rows: 1, left: 0, top: 0, width: 1, height: 1 } },
    placedAt, reveal: new Reveal(), record: new LightRecord(),
    dispose: () => { isDisposed = true },
    get isDisposed() { return isDisposed },
  }
}

describe('StandIns', () => {
  it('NFR-08: hands on what stands in for a picture that is lost before it could be seen', () => {
    const standIns = new StandIns()
    const [shown, lost, next] = [exhibit(0), exhibit(0.1, { lost: true }), exhibit(0.1, { decoded: false })]
    standIns.depart(shown)
    standIns.takeOver(lost, shown)
    standIns.depart(lost)
    expect(standIns.recent(0.1)).toEqual([lost])
    standIns.takeOver(next, lost)
    expect(standIns.of(next)).toBe(shown)
    expect([shown.isDisposed, lost.isDisposed]).toEqual([false, true])
  })

  it('lets go of what is lost and has nothing to hand on, and of everything after a second', () => {
    const standIns = new StandIns()
    const [lost, shown, other] = [exhibit(0, { lost: true }), exhibit(0), exhibit(0.1, { lost: true })]
    standIns.depart(lost)
    standIns.depart(shown)
    standIns.takeOver(other, shown)
    standIns.depart(other)
    expect(standIns.recent(0.5)).toEqual([other])
    expect(standIns.recent(1.2)).toEqual([])
    expect([lost, shown, other].every(({ isDisposed }) => isDisposed)).toBe(true)
  })

  it('NFR-09: keeps no more than 256 while nobody looks', () => {
    const standIns = new StandIns()
    const all = Array.from({ length: 1000 }, () => exhibit(0))
    const [first] = all
    const late = exhibit(0, { lost: true })
    if (first === undefined) throw new Error()
    standIns.depart(first)
    standIns.takeOver(late, first)
    standIns.depart(late)
    for (const one of all.slice(1)) standIns.depart(one)
    expect(all.filter(({ isDisposed }) => !isDisposed)).toHaveLength(256)
    expect([first.isDisposed, late.isDisposed, all.at(-1)?.isDisposed]).toEqual([true, true, false])
  })
})

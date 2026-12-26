import { describe, expect, it } from 'vitest'
import { Film, type FilmControl, type Look } from './film'
import { createImageStore, type StoredImage } from './image-store'
import { FakeBitmap, settle } from './testing'

const nothing = (): void => undefined

interface Options {
  /** Gaps of all frames in ms, the first one included. */
  readonly gaps: readonly number[]
  readonly control?: FilmControl
}

async function show({ gaps, control }: Options) {
  const store = createImageStore({ maxBytes: 1e7, decode: () => Promise.resolve(new FakeBitmap(10, 10)) })
  const first = store.add({ width: 10, height: 10, bytes: 0, load: () => new Blob([]) }, nothing)
  const film = new Film(first)
  const newImage = (): StoredImage => {
    const image = store.join(first, { bytes: 0, make: () => Promise.resolve(new FakeBitmap(10, 10)), done: nothing }, nothing)
    if (image === null) throw new Error('no room')
    return image
  }
  const images = [first]
  gaps.slice(1).forEach((gap) => {
    const image = newImage()
    images.push(image)
    film.add(image, gap)
  })
  film.setGap(1, gaps[0] ?? 0)
  await settle()
  if (control !== undefined) film.control(control)
  /** The number of the frame on the screen at `t`. */
  const at = (t: number, look: Partial<Look> = {}): number => {
    film.look(t, { still: false, holds: false, may: () => true, ...look })
    return images.findIndex(({ id }) => id === film.id) + 1
  }
  const over = (from: number, to: number, step = 0.01): number[] => {
    const seen: number[] = []
    for (let t = from; t < to - 1e-9; t += step) {
      const frame = at(t)
      if (seen.at(-1) !== frame) seen.push(frame)
    }
    return seen
  }
  return { film, first, images, newImage, at, over }
}

describe('Film (IMG-07)', () => {
  it('shows the first frame until it is told to run', async () => {
    const { film, at } = await show({ gaps: [100, 100] })
    expect([at(0), at(1), at(5)]).toEqual([1, 1, 1])
    expect(film.nextChange(5)).toBe(Infinity)
    film.control({ mode: 'running' })
    expect([at(6), at(6.09), at(6.11), at(6.21)]).toEqual([1, 1, 2, 1])
  })

  it('keeps each frame for its own time and says when the next one comes', async () => {
    const { film, at } = await show({ gaps: [100, 50, 200], control: { mode: 'running' } })
    expect(at(1)).toBe(1)
    expect(film.nextChange(1)).toBeCloseTo(1.1)
    expect(at(1.1)).toBe(2)
    expect(film.nextChange(1.1)).toBeCloseTo(1.15)
    expect(at(1.151)).toBe(3)
    expect(film.nextChange(1.151)).toBeCloseTo(1.35)
    expect(at(1.351)).toBe(1)
  })

  it('never shows a frame without a gap while it runs, not even the first one', async () => {
    const { at, over } = await show({ gaps: [0, 40, -1, 40], control: { mode: 'running' } })
    expect(at(0)).toBe(2)
    expect(over(0, 0.2)).toEqual([2, 4, 2, 4, 2])
  })

  it('stands still when no frame has a gap', async () => {
    const { film, at } = await show({ gaps: [0, -1, -1], control: { mode: 'running' } })
    expect([at(0), at(10)]).toEqual([1, 1])
    expect(film.nextChange(10)).toBe(Infinity)
  })

  it('plays as often as it is told and stays on the last frame', async () => {
    const { film, over } = await show({ gaps: [50, 50], control: { mode: 'running', plays: 2 } })
    expect(over(0, 1)).toEqual([1, 2, 1, 2])
    expect(film.nextChange(1)).toBe(Infinity)
    film.control({ mode: 'stopped' })
    film.control({ mode: 'running' })
    // It goes on from where it stands.
    expect(over(1, 2)).toEqual([2, 1, 2])
  })

  it('counts whole rounds that nobody saw, too', async () => {
    const { at } = await show({ gaps: [50, 50], control: { mode: 'running', plays: 3 } })
    expect([at(0), at(0.26), at(0.36), at(0.9)]).toEqual([1, 2, 2, 2])
  })

  it('waits for more frames while it is still being loaded', async () => {
    const { film, images, newImage, at, over } = await show({ gaps: [50, 50], control: { mode: 'loading' } })
    expect(over(0, 0.5)).toEqual([1, 2])
    expect(film.nextChange(0.5)).toBe(Infinity)
    for (let index = 0; index < 2; index += 1) {
      images.push(newImage())
      film.add(images.at(-1) ?? newImage(), 50)
    }
    await settle()
    // Not in a hurry for what it has waited.
    expect([at(0.51), at(0.52), at(0.57), at(0.7)]).toEqual([3, 3, 4, 4])
    film.control({ mode: 'running' })
    expect(at(0.75)).toBe(1)
  })

  it('goes to the frame that the program names, running or not', async () => {
    const { film, at } = await show({ gaps: [50, 50, 50] })
    film.control({ current: 3 })
    expect([at(0), at(1)]).toEqual([3, 3])
    film.control({ mode: 'running', current: 2 })
    expect([at(2), at(2.049), at(2.051)]).toEqual([2, 2, 3])
    film.control({ current: 9 })
    expect(at(2.06)).toBe(3)
  })

  it('NFR-03 shows no more than 30 frames a second, however short they are, and keeps pace', async () => {
    const { at } = await show({ gaps: Array.from({ length: 100 }, () => 10), control: { mode: 'running' } })
    const seen = Array.from({ length: 121 }, (_, index) => at(index / 120))
    expect(new Set(seen).size).toBeLessThanOrEqual(31)
    expect(new Set(seen).size).toBeGreaterThan(24)
    expect(seen.at(-1)).toBeGreaterThanOrEqual(95)
  })

  it('NFR-03 stands still while nobody looks', async () => {
    const { at } = await show({ gaps: [50, 500, 50, 50], control: { mode: 'running' } })
    expect([at(0), at(0.06), at(0.1)]).toEqual([1, 2, 2])
    expect(at(100)).toBe(2)
    expect(at(100.47)).toBe(3)
  })

  it('IMG-04 waits for the beam to have written the first frame', async () => {
    const { at } = await show({ gaps: [0, 50, 50], control: { mode: 'running' } })
    expect([0, 0.5, 1].map((t) => at(t, { holds: true }))).toEqual([2, 2, 2])
    expect([at(1.01), at(1.049), at(1.06)]).toEqual([2, 2, 3])
  })

  it('NFR-08 stays on its first frame when the user wants no motion', async () => {
    const { film, at } = await show({ gaps: [0, 50, 50], control: { mode: 'running' } })
    expect([0, 1, 2].map((t) => at(t, { still: true }))).toEqual([2, 2, 2])
    expect(film.nextChange(2)).toBe(Infinity)
    film.control({ mode: 'stopped', current: 3 })
    expect(at(3, { still: true })).toBe(3)
  })

  it('NFR-08 a frame that may not be shown is asked for again, and the last one always comes', async () => {
    const { film, at } = await show({ gaps: [50, 50, 50], control: { mode: 'running', plays: 1 } })
    expect(at(0)).toBe(1)
    const refuse = { may: () => false }
    expect([at(0.06, refuse), at(0.11, refuse), at(1, refuse)]).toEqual([1, 1, 1])
    expect(film.nextChange(1)).toBeCloseTo(1 + 1 / 30)
    expect(at(1.1)).toBe(3)
    expect(film.nextChange(1.1)).toBe(Infinity)
  })

  it('is asked with the frame that is shown and the one that comes', async () => {
    const { film, images, at } = await show({ gaps: [50, 50] })
    at(0)
    film.control({ current: 2 })
    const asked: number[][] = []
    at(1, { may: (shown, next) => asked.push([shown.id, next.id]) > 0 })
    at(2, { may: (shown, next) => asked.push([shown.id, next.id]) > 0 })
    expect(asked).toEqual([images.map(({ id }) => id)])
  })

  it('shows a frame that was replaced until the new one is there', async () => {
    const { film, images, newImage, at } = await show({ gaps: [50, 50] })
    expect(at(0)).toBe(1)
    images.push(newImage())
    film.replace(1, images[2] ?? newImage())
    expect(at(1)).toBe(1)
    expect(film.lost).toBe(false)
    await settle()
    expect(at(2)).toBe(3)
    expect(images[0]?.lost).toBe(true)
  })

  it('a frame that never comes leaves the old one', async () => {
    const { film, images, at } = await show({ gaps: [50, 50] })
    const broken = createImageStore({ maxBytes: 1e6, decode: () => Promise.reject(new Error('broken')) }).add({ width: 10, height: 10, bytes: 0, load: () => new Blob([]) }, nothing)
    film.replace(1, broken)
    await settle()
    expect([at(1), film.lost]).toEqual([1, false])
    expect(images[0]?.lost).toBe(false)
  })

  it('deletes a frame and stays with the picture that is shown', async () => {
    const { film, images, at } = await show({ gaps: [50, 60, 70], control: { current: 3 } })
    expect(at(0)).toBe(3)
    film.remove(1)
    expect([film.length, at(1), images[0]?.lost]).toEqual([2, 3, true])
    film.remove(2)
    expect([film.length, at(2), images[2]?.lost]).toEqual([1, 2, true])
  })

  it('frees all of its frames when nobody needs it any more', async () => {
    const { film, images, at } = await show({ gaps: [50, 50], control: { mode: 'running' } })
    at(0)
    film.retain()
    film.release()
    expect(images.map(({ lost }) => lost)).toEqual([false, false])
    film.release()
    expect(images.map(({ lost }) => lost)).toEqual([true, true])
    expect(film).toMatchObject({ lost: true, bitmap: null })
  })
})

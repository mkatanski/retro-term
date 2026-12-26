import { describe, expect, it, vi } from 'vitest'
import { originOf } from './bitmap-origin'
import { createImageStore, type Decode, type FrameWork, type ImageSource } from './image-store'
import { FakeBitmap, settle } from './testing'

const source = (width: number, height: number, bytes = 100): ImageSource => ({ width, height, bytes, load: () => new Blob([]) })
const nothing = (): void => undefined

function decoder(): { decode: (data: Blob) => Promise<ImageBitmap>; finish: (bitmap: ImageBitmap | Error) => Promise<void>; waiting: () => number } {
  const jobs: { resolve: (bitmap: ImageBitmap) => void; reject: (reason: Error) => void }[] = []
  return {
    decode: () => new Promise((resolve, reject) => { jobs.push({ resolve, reject }) }),
    finish: async (result) => {
      await settle()
      const job = jobs.shift()
      if (result instanceof Error) job?.reject(result)
      else job?.resolve(result)
      await settle()
    },
    waiting: () => jobs.length,
  }
}

describe('ImageStore', () => {
  it('decodes in the background and says when a picture is there', async () => {
    const { decode, finish } = decoder()
    const changed = vi.fn()
    const image = createImageStore({ maxBytes: 1e6, decode }).add(source(10, 20), changed)
    expect(image).toMatchObject({ width: 10, height: 20, bitmap: null, lost: false })
    const bitmap = new FakeBitmap(10, 20)
    await finish(bitmap)
    expect(image.bitmap).toBe(bitmap)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('gives every picture its own id', () => {
    const store = createImageStore({ maxBytes: 1e6, decode: decoder().decode })
    expect(store.add(source(1, 1), nothing).id).not.toBe(store.add(source(1, 1), nothing).id)
  })

  it('IMG-05: decodes no more than two pictures at a time', async () => {
    const { decode, finish, waiting } = decoder()
    const store = createImageStore({ maxBytes: 1e6, decode })
    const images = [1, 2, 3, 4].map((width) => store.add(source(width, 1), nothing))
    await settle()
    expect(waiting()).toBe(2)
    await finish(new FakeBitmap(1, 1))
    await finish(new Error('broken'))
    await finish(new FakeBitmap(3, 1))
    await finish(new FakeBitmap(4, 1))
    expect(images.map((image) => image.bitmap?.width ?? image.lost)).toEqual([1, true, 3, 4])
  })

  it('IMG-05: a file that cannot be decoded is lost and nothing else happens', async () => {
    const { decode, finish } = decoder()
    const changed = vi.fn()
    const image = createImageStore({ maxBytes: 1e6, decode }).add({ ...source(10, 10), load: () => Promise.reject(new Error('no pixels')) }, changed)
    await settle()
    expect(image.lost).toBe(true)
    expect(changed).toHaveBeenCalledTimes(1)
    await finish(new FakeBitmap(1, 1))
  })

  it('IMG-05: a file that turns out larger than it said is not kept', async () => {
    const { decode, finish } = decoder()
    const image = createImageStore({ maxBytes: 1e9, decode }).add(source(10, 10), nothing)
    const bitmap = new FakeBitmap(5000, 10)
    await finish(bitmap)
    expect(image).toMatchObject({ bitmap: null, lost: true })
    expect(bitmap.closed).toBe(true)
  })

  it('IMG-05: a file that turns out to have another size than it said is not kept, even a smaller one', async () => {
    for (const [width, height] of [[20, 10], [10, 9], [5, 20]] as const) {
      const { decode, finish } = decoder()
      const image = createImageStore({ maxBytes: 1e9, decode }).add(source(10, 20), nothing)
      const bitmap = new FakeBitmap(width, height)
      await finish(bitmap)
      expect(image).toMatchObject({ bitmap: null, lost: true })
      expect(bitmap.closed).toBe(true)
    }
  })

  it('IMG-05: the oldest pictures go when the memory is used up', async () => {
    const { decode, finish } = decoder()
    const store = createImageStore({ maxBytes: 3 * 100 * 100 * 4 + 50_000, decode })
    const changed = vi.fn()
    const images = [0, 1, 2].map(() => store.add(source(100, 100), changed))
    const bitmaps = images.map(() => new FakeBitmap(100, 100))
    for (const bitmap of bitmaps) await finish(bitmap)
    expect(images.map((image) => image.lost)).toEqual([false, false, false])
    changed.mockClear()
    const newest = store.add(source(100, 100), nothing)
    expect(images.map((image) => image.lost)).toEqual([true, false, false])
    expect(bitmaps.map((bitmap) => bitmap.closed)).toEqual([true, false, false])
    expect(changed).toHaveBeenCalledTimes(1)
    await finish(new FakeBitmap(100, 100))
    expect(newest.lost).toBe(false)
  })

  it('IMG-05: a picture that alone is too large never gets in, and pushes nothing out', async () => {
    const { decode, finish } = decoder()
    const store = createImageStore({ maxBytes: 100_000, decode })
    const small = store.add(source(10, 10), nothing)
    await finish(new FakeBitmap(10, 10))
    expect(store.add(source(1000, 1000), nothing).lost).toBe(true)
    expect(small.lost).toBe(false)
  })

  it('NFR-09: tens of thousands of pictures that wait do not hold it up', () => {
    const store = createImageStore({ maxBytes: 256e6, decode: decoder().decode })
    const started = performance.now()
    const images = Array.from({ length: 30_000 }, () => store.add(source(1, 1), nothing))
    for (const image of images) image.release()
    expect(performance.now() - started).toBeLessThan(500)
  })

  it('counts what waits to be decoded as well: many large files cannot pile up', () => {
    const store = createImageStore({ maxBytes: 1_000_000, decode: decoder().decode })
    const images = Array.from({ length: 5 }, () => store.add(source(1, 1, 400_000), nothing))
    expect(images.map((image) => image.lost)).toEqual([true, true, true, false, false])
  })

  it('frees a picture when nothing uses it any more', async () => {
    const { decode, finish } = decoder()
    const store = createImageStore({ maxBytes: 1e6, decode })
    const image = store.add(source(10, 10), nothing)
    const bitmap = new FakeBitmap(10, 10)
    await finish(bitmap)
    image.retain()
    image.release()
    expect(bitmap.closed).toBe(false)
    image.release()
    expect(bitmap.closed).toBe(true)
    expect(image).toMatchObject({ bitmap: null, lost: true })
  })

  it('throws away a bitmap that arrives for a picture nobody wants any more', async () => {
    const { decode, finish } = decoder()
    const store = createImageStore({ maxBytes: 1e6, decode })
    const changed = vi.fn()
    const image = store.add(source(10, 10), changed)
    await settle()
    image.release()
    const bitmap = new FakeBitmap(10, 10)
    await finish(bitmap)
    expect(bitmap.closed).toBe(true)
    expect(changed).not.toHaveBeenCalled()
  })

  it('tells those who wait when a picture is there, and when it never will be', async () => {
    const { decode, finish } = decoder()
    const store = createImageStore({ maxBytes: 1e6, decode })
    const [image, broken, unwanted] = [1, 1, 1].map((side) => store.add(source(side, side), nothing))
    const answers = [image, broken, unwanted].map((one) => one?.loaded() ?? Promise.resolve(undefined))
    const bitmap = new FakeBitmap(1, 1)
    await finish(bitmap)
    await finish(new Error('broken'))
    unwanted?.release()
    expect(await Promise.all(answers)).toEqual([bitmap, null, null])
    expect(await image?.loaded()).toBe(bitmap)
    expect(await broken?.loaded()).toBeNull()
  })
})

describe('frames in the ImageStore', () => {
  const frame = (bytes = 0, make: FrameWork['make'] = () => Promise.resolve(new FakeBitmap(100, 100)), done = nothing): FrameWork => ({ bytes, make, done })
  const FRAME = 100 * 100 * 4 + 8_192
  const decode = (): Promise<ImageBitmap> => Promise.resolve(new FakeBitmap(100, 100))

  it('IMG-07 makes them in turn, with a decoder at hand', async () => {
    const store = createImageStore({ maxBytes: 1e6, decode })
    const film = store.add(source(100, 100), nothing)
    const made = vi.fn<(decode: Decode) => Promise<ImageBitmap>>(() => Promise.resolve(new FakeBitmap(100, 100)))
    const second = store.join(film, frame(0, made), nothing)
    await settle()
    expect(made).toHaveBeenCalledExactlyOnceWith(decode)
    expect(second).toMatchObject({ width: 100, height: 100, lost: false })
    expect(second?.id).not.toBe(film.id)
    expect(second?.bitmap).not.toBeNull()
  })

  it('IMG-07 exposes them like the first picture, also when that has been replaced', async () => {
    const store = createImageStore({ maxBytes: 1e6, decode })
    const film = store.add(source(100, 100), nothing)
    await settle()
    const first = film.bitmap
    const second = store.join(film, frame(), nothing)
    await settle()
    film.release()
    const third = second && store.join(second, frame(), nothing)
    await settle()
    expect(first).not.toBeNull()
    expect([second, third].map((one) => one?.bitmap && originOf(one.bitmap))).toEqual([first, first])
  })

  it('IMG-08 a film goes as a whole, the oldest first', async () => {
    const store = createImageStore({ maxBytes: 4 * FRAME, decode })
    const changed = vi.fn()
    const old = store.add(source(100, 100), changed)
    const picture = store.add(source(100, 100), nothing)
    const late = store.join(old, frame(), changed)
    await settle()
    changed.mockClear()
    const newest = store.add(source(100, 100), nothing)
    const another = store.add(source(100, 100), nothing)
    expect([old, late, picture, newest, another].map((image) => image?.lost)).toEqual([true, true, false, false, false])
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('IMG-08 a frame pushes out other pictures, but never the film it belongs to', async () => {
    const store = createImageStore({ maxBytes: 3 * FRAME + 100, decode })
    const other = store.add(source(100, 100), nothing)
    const film = store.add(source(100, 100), nothing)
    const [second, third, fourth] = [1, 2, 3].map(() => store.join(film, frame(), nothing))
    expect(other.lost).toBe(true)
    expect([film, second, third].map((image) => image?.lost)).toEqual([false, false, false])
    expect(fourth).toBeNull()
    await settle()
    third?.release()
    expect(store.join(film, frame(), nothing)).not.toBeNull()
    expect(store.join(film, frame(1e6), nothing)).toBeNull()
  })

  it('IMG-08 nothing joins a film that is gone', () => {
    const store = createImageStore({ maxBytes: 1e6, decode })
    const film = store.add(source(100, 100), nothing)
    film.release()
    expect(store.join(film, frame(), nothing)).toBeNull()
  })

  it('says once when it no longer needs what a frame is made of, whatever has become of it', async () => {
    const store = createImageStore({ maxBytes: 5 * FRAME, decode: decoder().decode })
    const waits = store.add(source(100, 100), nothing)
    const film = store.add(source(100, 100), nothing)
    const done = vi.fn()
    // Both decoders are busy.
    const dropped = store.join(film, frame(0, undefined, done), nothing)
    store.join(film, frame(0, undefined, done), nothing)
    await settle()
    expect(done).not.toHaveBeenCalled()
    dropped?.release()
    expect(done).toHaveBeenCalledTimes(1)
    waits.release()
    film.release()
    store.join(film, frame(1e6, undefined, done), nothing)
    expect(done).toHaveBeenCalledTimes(2)

    const free = createImageStore({ maxBytes: 5 * FRAME, decode })
    const made = vi.fn()
    free.join(free.add(source(100, 100), nothing), frame(0, undefined, made), nothing)
    await settle()
    expect(made).toHaveBeenCalledTimes(1)
  })
})

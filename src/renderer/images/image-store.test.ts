import { describe, expect, it, vi } from 'vitest'
import { originOf } from './bitmap-origin'
import { createImageStore, type ImageSource } from './image-store'
import { cropFake, FakeBitmap, settle } from './testing'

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
    for (const image of images) store.release(image)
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
    store.retain(image)
    store.release(image)
    expect(bitmap.closed).toBe(false)
    store.release(image)
    expect(bitmap.closed).toBe(true)
    expect(image).toMatchObject({ bitmap: null, lost: true })
  })

  it('throws away a bitmap that arrives for a picture nobody wants any more', async () => {
    const { decode, finish } = decoder()
    const store = createImageStore({ maxBytes: 1e6, decode })
    const changed = vi.fn()
    const image = store.add(source(10, 10), changed)
    await settle()
    store.release(image)
    const bitmap = new FakeBitmap(10, 10)
    await finish(bitmap)
    expect(bitmap.closed).toBe(true)
    expect(changed).not.toHaveBeenCalled()
  })

  it('cuts a part out of a picture', async () => {
    const { decode, finish } = decoder()
    const store = createImageStore({ maxBytes: 1e6, decode, crop: cropFake })
    const image = store.add(source(10, 10), nothing)
    await finish(new FakeBitmap(10, 10))
    const part = store.crop(image, { x: 1, y: 2, width: 3, height: 4 }, nothing)
    expect(part).toMatchObject({ width: 3, height: 4, bitmap: null })
    await settle()
    expect(part.bitmap).toMatchObject({ cut: { x: 1, y: 2, width: 3, height: 4 } })
  })

  it('remembers what a part of a part was cut from', async () => {
    const { decode, finish } = decoder()
    const store = createImageStore({ maxBytes: 1e6, decode, crop: cropFake })
    const whole = new FakeBitmap(10, 10)
    const image = store.add(source(10, 10), nothing)
    await finish(whole)
    const part = store.crop(image, { x: 1, y: 2, width: 3, height: 4 }, nothing)
    await settle()
    const smaller = store.crop(part, { x: 0, y: 0, width: 1, height: 1 }, nothing)
    await settle()
    expect(originOf(whole)).toBe(whole)
    expect(smaller.bitmap && originOf(smaller.bitmap)).toBe(whole)
  })
})

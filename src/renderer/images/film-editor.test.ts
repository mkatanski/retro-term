import { describe, expect, it, vi } from 'vitest'
import { Film } from './film'
import { FilmEditor, type Patch } from './film-editor'
import type { Layer } from './frame-composer'
import { createImageStore } from './image-store'
import { FakeBitmap, settle } from './testing'

const nothing = (): void => undefined
const LARGE = 4_096

/** What a frame was made of, in words. */
class MadeBitmap extends FakeBitmap {
  readonly recipe: string
  constructor(width: number, height: number, recipe: string) {
    super(width, height)
    this.recipe = recipe
  }
}

interface Options {
  readonly side?: number
  readonly maxBytes?: number
  readonly rest?: () => Promise<void>
}

async function setUp({ side = 100, maxBytes = 1e9, rest = () => Promise.resolve() }: Options = {}) {
  const store = createImageStore({
    maxBytes,
    decode: async (data) => {
      const [name = '', width = '0', height = '0'] = (await data.text()).split(' ')
      if (name === 'broken') throw new Error(name)
      return new MadeBitmap(Number(width), Number(height), name)
    },
  })
  const compose = vi.fn((size: { width: number; height: number }, background: number, layers: readonly Layer[]): ImageBitmap =>
    new MadeBitmap(size.width, size.height, `(${[...(background === 0 ? [] : [`#${background}`]), ...layers.map(({ bitmap, from, x, y, overwrites }) =>
      `${bitmap instanceof MadeBitmap ? bitmap.recipe : '?'}[${from.x} ${from.y} ${from.width} ${from.height}]${overwrites ? '=' : '+'}${x} ${y}`)].join(' ')})`))
  const picture = (name: string, width = side, height = side): Patch['source'] => ({ width, height, bytes: 10, load: () => new Blob([`${name} ${width} ${height}`]) })
  const film = new Film(store.add(picture('root'), nothing))
  const editor = new FilmEditor({ store, compose, changed: nothing, rest })
  const recipe = (number: number): string | undefined => {
    const bitmap = film.image(number)?.bitmap
    return bitmap instanceof MadeBitmap ? bitmap.recipe : undefined
  }
  const done = async (): Promise<void> => { for (let round = 0; round < 20; round += 1) await settle() }
  await done()
  return { store, film, editor, picture, recipe, done, compose }
}
const PLAIN = { x: 0, y: 0, overwrites: false }

describe('FilmEditor (IMG-07)', () => {
  it('makes a frame from its picture alone, on a colour, or on another frame', async () => {
    const { film, editor, picture, recipe, done } = await setUp()
    expect(editor.add(film, { source: picture('a'), ...PLAIN }, { background: 0, base: null }, 40)).toBe(true)
    expect(editor.add(film, { source: picture('b', 20, 10), ...PLAIN, x: 5, y: 6 }, { background: 0xff0000ff, base: null }, 40)).toBe(true)
    expect(editor.add(film, { source: picture('c', 20, 10), x: 1, y: 2, overwrites: true }, { background: 7, base: 2 }, 40)).toBe(true)
    await done()
    expect(film.length).toBe(4)
    expect(recipe(2)).toBe('(a[0 0 100 100]+0 0)')
    expect(recipe(3)).toBe('(#4278190335 b[0 0 20 10]+5 6)')
    expect(recipe(4)).toBe('((a[0 0 100 100]+0 0)[0 0 100 100]=0 0 c[0 0 20 10]=1 2)')
  })

  it('edits a frame, and keeps what it was until that is done', async () => {
    const { film, editor, picture, recipe, done } = await setUp()
    editor.edit(film, { source: picture('a', 10, 10), ...PLAIN, x: 3 }, 1)
    editor.edit(film, { source: picture('b', 10, 10), ...PLAIN, x: 4 }, 1)
    expect(film.lost).toBe(false)
    await done()
    expect(recipe(1)).toBe('((root[0 0 100 100]=0 0 a[0 0 10 10]+3 0)[0 0 100 100]=0 0 b[0 0 10 10]+4 0)')
  })

  it('copies between frames, all copies to one frame in one go', async () => {
    const { film, editor, picture, recipe, done, compose } = await setUp()
    editor.add(film, { source: picture('a'), ...PLAIN }, { background: 0, base: null }, 40)
    await done()
    compose.mockClear()
    const rect = { x: 1, y: 2, width: 3, height: 4 }
    for (const x of [5, 6, 7]) editor.compose(film, { number: 1, rect }, { number: 2, x, y: 8 }, x === 6)
    await done()
    expect(compose).toHaveBeenCalledTimes(1)
    expect(recipe(2)).toBe('((a[0 0 100 100]+0 0)[0 0 100 100]=0 0 root[1 2 3 4]+5 8 root[1 2 3 4]=6 8 root[1 2 3 4]+7 8)')
  })

  it('takes frames as they were when it was told, whatever happens to them after that', async () => {
    const { film, editor, picture, recipe, done } = await setUp()
    const rect = { x: 0, y: 0, width: 1, height: 1 }
    editor.add(film, { source: picture('a'), ...PLAIN }, { background: 0, base: null }, 40)
    editor.add(film, { source: picture('b'), ...PLAIN }, { background: 0, base: null }, 40)
    await done()
    editor.compose(film, { number: 1, rect }, { number: 2, x: 1, y: 1 }, false)
    editor.compose(film, { number: 2, rect }, { number: 3, x: 2, y: 2 }, false)
    editor.compose(film, { number: 1, rect }, { number: 2, x: 3, y: 3 }, false)
    editor.compose(film, { number: 2, rect }, { number: 2, x: 4, y: 4 }, false)
    await done()
    const second = '((a[0 0 100 100]+0 0)[0 0 100 100]=0 0 root[0 0 1 1]+1 1)'
    expect(recipe(3)).toBe(`((b[0 0 100 100]+0 0)[0 0 100 100]=0 0 ${second}[0 0 1 1]+2 2)`)
    const third = `(${second}[0 0 100 100]=0 0 root[0 0 1 1]+3 3)`
    expect(recipe(2)).toBe(`(${third}[0 0 100 100]=0 0 ${third}[0 0 1 1]+4 4)`)
  })

  it('a picture that cannot be decoded changes nothing, and the film goes on', async () => {
    const { film, editor, picture, recipe, done } = await setUp()
    editor.edit(film, { source: picture('broken'), ...PLAIN }, 1)
    editor.add(film, { source: picture('broken'), ...PLAIN }, { background: 0, base: 1 }, 40)
    editor.add(film, { source: { ...picture('small', 5, 5), width: 6 }, ...PLAIN }, { background: 1, base: null }, 40)
    await done()
    expect([recipe(1), recipe(2), recipe(3)]).toEqual(['(root[0 0 100 100]=0 0)', '((root[0 0 100 100]=0 0)[0 0 100 100]=0 0)', '(#1)'])
    expect(film.lost).toBe(false)
  })

  it('IMG-08 has no room for more than the memory holds, nor for frames without end', async () => {
    const { film, editor, picture, done } = await setUp({ side: 1000, maxBytes: 4 * 4_020_000 })
    const add = (): boolean => editor.add(film, { source: picture('a'), ...PLAIN }, { background: 0, base: null }, 40)
    expect([add(), add(), add(), add()]).toEqual([true, true, true, false])
    await done()
    expect([film.length, film.lost, add()]).toEqual([4, false, false])

    const small = await setUp({ side: 1 })
    const many = Array.from({ length: LARGE + 1 }, () => small.editor.add(small.film, { source: small.picture('a'), ...PLAIN }, { background: 0, base: null }, 40))
    expect(many.filter(Boolean)).toHaveLength(LARGE - 1)
  })

  it('NFR-09 the memory is free again as soon as frames are replaced', async () => {
    const { store, film, editor, picture, done } = await setUp({ side: 1000, maxBytes: 3 * 4_020_000 })
    for (let round = 0; round < 5; round += 1) {
      expect(editor.edit(film, { source: picture('a'), ...PLAIN }, 1)).toBe(true)
      expect(editor.edit(film, { source: picture('b'), ...PLAIN }, 1)).toBe(true)
      await done()
      film.look(round, { still: false, holds: false, may: () => true })
    }
    film.release()
    const other = new Film(store.add(picture('x'), nothing))
    const add = (): boolean => editor.add(other, { source: picture('a'), ...PLAIN }, { background: 0, base: null }, 40)
    expect([add(), add(), add()]).toEqual([true, true, false])
  })

  it('NFR-09 lets the output wait while there is more to make than a moment takes', async () => {
    let go: (() => void)[] = []
    const { film, editor, done } = await setUp({ side: LARGE, rest: () => new Promise((resolve) => { go.push(resolve) }) })
    const rect = { x: 0, y: 0, width: 1, height: 1 }
    expect(editor.busy()).toBeNull()
    editor.compose(film, { number: 1, rect }, { number: 1, x: 5, y: 5 }, false)
    const waits = editor.busy()
    expect(waits).not.toBeNull()
    const over = vi.fn()
    void waits?.then(over)
    await done()
    expect(over).not.toHaveBeenCalled()
    for (const next of go) next()
    go = []
    await done()
    expect(over).toHaveBeenCalledTimes(1)
    expect(editor.busy()).toBeNull()
  })

  it('NFR-09 waits for nothing once the film is gone', async () => {
    const { film, editor, done } = await setUp({ side: LARGE, rest: () => new Promise(() => undefined) })
    const rect = { x: 0, y: 0, width: 1, height: 1 }
    for (let round = 0; round < 4; round += 1) {
      editor.compose(film, { number: 1, rect }, { number: 1, x: 5, y: 5 }, false)
      editor.add(film, { source: { width: 1, height: 1, bytes: 1, load: () => new Blob([]) }, ...PLAIN }, { background: 0, base: 1 }, 40)
    }
    const waits = editor.busy()
    editor.dispose()
    await done()
    await waits
    expect(editor.busy()).toBeNull()
  })
})

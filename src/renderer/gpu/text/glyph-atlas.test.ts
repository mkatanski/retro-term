import { describe, expect, it } from 'vitest'
import { GlyphAtlas, type AtlasStore, type GlyphImage, type GlyphRequest } from './glyph-atlas'

const PAGE = 64
/** Shelves are rounded up to 12 px: 5 rows of 6 glyphs. */
const GLYPHS_PER_PAGE = 30

/** Every glyph is a 10 x 10 square filled with a value that identifies its text. */
const signature = (grapheme: string): number => 1 + ((grapheme.codePointAt(0) ?? 0) % 251)
const draw = ({ grapheme }: GlyphRequest): GlyphImage => ({
  left: 0, top: 0, width: 10, height: 10, colored: false, pixels: new Uint8Array(400).fill(signature(grapheme)),
})

/** Keeps the texture in memory, as the GPU would. */
class MemoryStore implements AtlasStore {
  pages: Uint8Array[] = []
  grow(pages: number): void {
    while (this.pages.length < pages) this.pages.push(new Uint8Array(PAGE * PAGE))
  }
  upload(page: number, x: number, y: number, image: GlyphImage): void {
    for (let row = 0; row < image.height; row++) {
      this.pages[page]?.fill(image.pixels[0] ?? 0, (y + row) * PAGE + x, (y + row) * PAGE + x + image.width)
    }
  }
  at(page: number, x: number, y: number): number | undefined {
    return this.pages[page]?.[y * PAGE + x]
  }
}

const request = (grapheme: string, style: Partial<GlyphRequest> = {}): GlyphRequest => ({ grapheme, bold: false, italic: false, wide: false, ...style })

describe('GlyphAtlas', () => {
  const setUp = (pageLimit: number) => {
    const store = new MemoryStore()
    const drawn: string[] = []
    const atlas = new GlyphAtlas({ pageSize: PAGE, pageLimit, store, draw: (glyph) => { drawn.push(glyph.grapheme); return draw(glyph) } })
    return { store, drawn, atlas }
  }

  it('draws each glyph once and returns the same place afterwards', () => {
    const { atlas, drawn } = setUp(1)
    expect(atlas.get(request('a'), true)).toBe(atlas.get(request('a'), true))
    expect(drawn).toEqual(['a'])
  })

  it('keeps bold, italic and wide versions apart', () => {
    const { atlas, drawn } = setUp(1)
    for (const style of [{}, { bold: true }, { italic: true }, { wide: true }, { bold: true, italic: true }]) atlas.get(request('a', style), true)
    expect(drawn).toHaveLength(5)
  })

  it('spends no texture space on glyphs without ink', () => {
    const store = new MemoryStore()
    const atlas = new GlyphAtlas({ pageSize: PAGE, pageLimit: 1, store, draw: () => ({ left: 0, top: 0, width: 0, height: 0, colored: false, pixels: new Uint8Array() }) })
    expect(atlas.get(request('\u00a0'), true)).toMatchObject({ width: 0, height: 0 })
  })

  it('TEXT-06: grows page by page up to the limit, then forgets everything and announces it', () => {
    const { atlas, store } = setUp(2)
    const generation = atlas.generation
    for (let code = 0; code < 2 * GLYPHS_PER_PAGE; code++) atlas.get(request(String.fromCodePoint(0x4e00 + code)), true)
    expect(store.pages).toHaveLength(2)
    expect(atlas.generation).toBe(generation)
    atlas.get(request('!'), true)
    expect(atlas.generation).toBe(generation + 1)
    expect(store.pages).toHaveLength(2)
  })

  it('TEXT-06: grows past the limit when nothing may be forgotten', () => {
    const { atlas, store } = setUp(1)
    const generation = atlas.generation
    for (let code = 0; code < 100; code++) atlas.get(request(String.fromCodePoint(0x4e00 + code)), false)
    expect(atlas.generation).toBe(generation)
    expect(store.pages.length).toBeGreaterThanOrEqual(3)
  })

  it('TEXT-06: every glyph handed out in one generation is intact, however many came before', () => {
    const { atlas, store } = setUp(2)
    for (let code = 0; code < 5000; code++) atlas.get(request(String.fromCodePoint(0x4e00 + code)), true)
    const visible = Array.from({ length: 200 }, (_, index) => String.fromCodePoint(0x6000 + index * 3))
    const places = visible.map((grapheme) => ({ grapheme, glyph: atlas.get(request(grapheme), false) }))
    for (const { grapheme, glyph } of places) {
      expect(store.at(glyph.page, glyph.x, glyph.y)).toBe(signature(grapheme))
      expect(store.at(glyph.page, glyph.x + 9, glyph.y + 9)).toBe(signature(grapheme))
    }
  })

  it('TEXT-06: a screen with more glyphs than the atlas holds is intact', () => {
    const { atlas, store } = setUp(1)
    for (let code = 0; code < GLYPHS_PER_PAGE / 2; code++) atlas.get(request(String.fromCodePoint(0x4e00 + code)), true)
    const visible = Array.from({ length: 100 }, (_, index) => String.fromCodePoint(0x6000 + index))
    const places = atlas.collect((glyphFor) => visible.map((grapheme) => ({ grapheme, glyph: glyphFor(request(grapheme)) })))
    expect(places).toHaveLength(visible.length)
    for (const { grapheme, glyph } of places) expect(store.at(glyph.page, glyph.x, glyph.y)).toBe(signature(grapheme))
  })

  it('collects in one go when nothing had to be forgotten', () => {
    const { atlas } = setUp(1)
    let runs = 0
    atlas.collect((glyphFor) => { runs++; return glyphFor(request('a')) })
    expect(runs).toBe(1)
  })

  it('forgets all glyphs on demand, for a new font size', () => {
    const { atlas, drawn } = setUp(1)
    atlas.get(request('a'), true)
    atlas.clear()
    atlas.get(request('a'), true)
    expect(drawn).toEqual(['a', 'a'])
  })
})

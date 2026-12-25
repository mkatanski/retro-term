import type { LigatureTile } from './ligatures'
import { ShelfPacker } from './shelf-packer'

export interface GlyphRequest {
  readonly grapheme: string
  readonly bold: boolean
  readonly italic: boolean
  readonly wide: boolean
  /** The part of a sign that is drawn in place of the grapheme. */
  readonly tile?: LigatureTile | undefined
}

/** Where a glyph's pixels go, in device px relative to the top-left corner of its cell. */
interface GlyphBounds {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  /** True for emoji, which bring their own colours. */
  readonly colored: boolean
}

export interface GlyphImage extends GlyphBounds {
  /** RGBA, sRGB, not premultiplied. Coverage is in alpha. */
  readonly pixels: Uint8Array<ArrayBuffer>
}

export interface AtlasGlyph extends GlyphBounds {
  readonly page: number
  readonly x: number
  readonly y: number
}

/** The texture behind the atlas. */
export interface AtlasStore {
  /** Makes room for this many pages and keeps what is on the existing ones. */
  grow(pages: number): void
  upload(page: number, x: number, y: number, image: GlyphImage): void
}

export interface GlyphAtlasOptions {
  readonly pageSize: number
  /** Beyond this many pages old glyphs are dropped instead of taking more memory. */
  readonly pageLimit: number
  readonly store: AtlasStore
  readonly draw: (request: GlyphRequest) => GlyphImage
}

/** Glyph images, drawn when first needed. */
export class GlyphAtlas {
  readonly #options: GlyphAtlasOptions
  readonly #packer: ShelfPacker
  /** One map per combination of bold, italic, wide and part of a sign. */
  readonly #glyphs = Array.from({ length: 16 }, () => new Map<string, AtlasGlyph>())
  #pages = 0
  #generation = 0

  constructor(options: GlyphAtlasOptions) {
    this.#options = options
    this.#packer = new ShelfPacker(options.pageSize)
  }

  /** Changes when glyphs handed out earlier have become invalid. */
  get generation(): number {
    return this.#generation
  }

  /** `mayEvict` allows dropping all other glyphs when the atlas is full; without it the atlas grows. */
  get(request: GlyphRequest, mayEvict: boolean): AtlasGlyph {
    const style = (request.bold ? 1 : 0) | (request.italic ? 2 : 0) | (request.wide ? 4 : 0) | (request.tile === undefined ? 0 : 8)
    const key = request.tile?.id ?? request.grapheme
    const known = this.#glyphs[style]?.get(key)
    if (known !== undefined) return known
    const image = this.#options.draw(request)
    const glyph = this.#store(image, mayEvict)
    this.#glyphs[style]?.set(key, glyph)
    return glyph
  }

  /**
   * Runs `use` with a lookup whose glyphs are all intact together at the end. When the atlas had to be emptied on
   * the way, the first glyphs may be overwritten, so it runs again and the atlas may only grow.
   */
  collect<T>(use: (glyphFor: (request: GlyphRequest) => AtlasGlyph) => T): T {
    const before = this.#generation
    const result = use((request) => this.get(request, true))
    return before === this.#generation ? result : use((request) => this.get(request, false))
  }

  clear(): void {
    this.#packer.clear()
    for (const map of this.#glyphs) map.clear()
    this.#generation++
  }

  #store(image: GlyphImage, mayEvict: boolean): AtlasGlyph {
    const { left, top, width, height, colored } = image
    if (width === 0 || height === 0) return { left, top, width: 0, height: 0, colored, page: 0, x: 0, y: 0 }
    let slot = this.#packer.place(width, height)
    if (slot === null) {
      if (this.#pages < this.#options.pageLimit || !mayEvict) this.#addPages()
      else this.clear()
      slot = this.#packer.place(width, height)
    }
    if (slot === null) throw new Error(`A glyph of ${width} x ${height} px does not fit on an atlas page`)
    this.#options.store.upload(slot.page, slot.x, slot.y, image)
    return { left, top, width, height, colored, ...slot }
  }

  /** Doubles, because growing copies the whole texture. */
  #addPages(): void {
    const { pageLimit, store } = this.#options
    const doubled = Math.max(1, this.#pages * 2)
    this.#pages = this.#pages < pageLimit ? Math.min(pageLimit, doubled) : doubled
    store.grow(this.#pages)
    this.#packer.setPages(this.#pages)
  }
}

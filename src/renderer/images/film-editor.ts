import type { Film } from './film'
import { allOf, type Compose, type Layer } from './frame-composer'
import type { Decode, ImageSource, ImageStore, PixelRect, StoredImage } from './image-store'

export interface FilmEditorOptions {
  readonly store: ImageStore
  readonly compose: Compose
  readonly changed: () => void
  /** Lets the rest of the app have its turn before the next frame is made. */
  readonly rest: () => Promise<void>
}

/** A picture that goes into a frame. */
export interface Patch {
  readonly source: ImageSource
  readonly x: number
  readonly y: number
  readonly overwrites: boolean
}

/** What a new frame begins with: a frame there is, or a colour, 0xRRGGBBAA. */
export interface Ground {
  readonly background: number
  readonly base: number | null
}

/** What a layer is made of is not there yet. Null when that goes wrong: then the frame does without. */
interface Part {
  readonly load: (decode: Decode) => Promise<Layer | null>
  readonly done: () => void
}

/** A frame that waits to be made. */
interface Job {
  readonly image: StoredImage
  readonly parts: Part[]
  /** Pixels to be painted. */
  pixels: number
}

/** Frames of one film. They cost memory by their number, too. */
const MAX_FRAMES = 4_096
/** Pixels that may wait to be painted, a few hundredths of a second. The largest frame alone is more. */
const MAX_WAITING = 8 * 1024 * 1024

/** Makes the frames of films, one after the other, each from pictures as they were when that was asked for (IMG-07). */
export class FilmEditor {
  private readonly options: FilmEditorOptions
  /** Pixels that wait to be painted. */
  private waiting = 0
  private listeners: (() => void)[] = []
  /** The frame that further copies may go into, as nothing else needs it as it is. */
  private open: Job | null = null

  constructor(options: FilmEditorOptions) {
    this.options = options
  }

  /** One more frame, `gap` in milliseconds. False when there is no room for it. */
  add(film: Film, patch: Patch, { background, base }: Ground, gap: number): boolean {
    const under = base === null ? undefined : film.image(base)
    if (film.length >= MAX_FRAMES) return false
    const ground = under === undefined ? [] : [this.whole(under)]
    const image = this.make(film, under === undefined ? background : 0, [...ground, this.patch(patch)], patch.source.bytes)
    if (image !== null) film.add(image, gap)
    return image !== null
  }

  /** Lays a picture over a frame that there is. */
  edit(film: Film, patch: Patch, number: number): boolean {
    const under = film.image(number)
    if (under === undefined) return false
    const image = this.make(film, 0, [this.whole(under), this.patch(patch)], patch.source.bytes)
    if (image !== null) film.replace(number, image)
    return image !== null
  }

  /** Lays a part of one frame over another. */
  compose(film: Film, from: { readonly number: number; readonly rect: PixelRect }, to: { readonly number: number; readonly x: number; readonly y: number }, overwrites: boolean): boolean {
    const [source, target] = [film.image(from.number), film.image(to.number)]
    if (source === undefined || target === undefined) return false
    const { open } = this
    const part = this.copy(source, from.rect, to.x, to.y, overwrites)
    if (open !== null && open === this.open && open.image === target) {
      open.parts.push(part)
      this.count(open, from.rect.width * from.rect.height)
      return true
    }
    const image = this.make(film, 0, [this.whole(target), part], 0)
    if (image !== null) film.replace(to.number, image)
    return image !== null
  }

  /** For whoever has more work: null, or when to go on (NFR-09). */
  busy(): Promise<void> | null {
    return this.waiting <= MAX_WAITING ? null : new Promise((resolve) => { this.listeners.push(resolve) })
  }

  /** Nobody waits for it any more. */
  dispose(): void {
    this.waiting = Number.NEGATIVE_INFINITY
    this.tell()
  }

  private make(film: Film, background: number, parts: readonly Part[], bytes: number): StoredImage | null {
    const { store, compose, changed, rest } = this.options
    const first = film.image(1)
    if (first === undefined) {
      for (const part of parts) part.done()
      return null
    }
    const { width, height } = first
    const own = [...parts]
    let job: Job | null = null
    const image = store.join(first, {
      bytes,
      make: async (decode) => {
        // Without this the whole queue would be one task: what needs no decoder never lets go.
        await rest()
        if (this.open === job) this.open = null
        const layers = (await Promise.all(own.map((part) => part.load(decode)))).filter((layer) => layer !== null)
        return compose({ width, height }, background, layers)
      },
      done: () => {
        if (this.open === job) this.open = null
        for (const part of own) part.done()
        if (job !== null) this.count(job, -job.pixels)
      },
    }, changed)
    if (image === null) return null
    job = { image, parts: own, pixels: 0 }
    this.count(job, width * height)
    this.open = job
    return image
  }

  private count(job: Job, pixels: number): void {
    job.pixels += pixels
    this.waiting += pixels
    if (this.waiting <= MAX_WAITING) this.tell()
  }

  private tell(): void {
    const { listeners } = this
    this.listeners = []
    for (const listener of listeners) listener()
  }

  private whole(image: StoredImage): Part {
    return this.copy(image, allOf(image), 0, 0, true)
  }

  private copy(image: StoredImage, from: PixelRect, x: number, y: number, overwrites: boolean): Part {
    // It is needed as it is now.
    if (this.open?.image === image) this.open = null
    image.retain()
    return {
      load: async () => {
        const bitmap = await image.loaded()
        return bitmap && { bitmap, from, x, y, overwrites }
      },
      done: () => { image.release() },
    }
  }

  private patch({ source, x, y, overwrites }: Patch): Part {
    let bitmap: ImageBitmap | null = null
    return {
      load: async (decode) => {
        bitmap = await Promise.resolve(source.load()).then(decode).catch(() => null)
        // Room was made for the size the file gave.
        const { width, height } = source
        return bitmap?.width === width && bitmap.height === height ? { bitmap, from: allOf(source), x, y, overwrites } : null
      },
      done: () => { bitmap?.close() },
    }
  }
}

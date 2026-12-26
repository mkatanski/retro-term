import { noteOrigin } from './bitmap-origin'
import type { PixelSize } from './picture-frame'

export interface PixelRect extends PixelSize {
  readonly x: number
  readonly y: number
}

export interface ImageSource extends PixelSize {
  /** Memory the picture needs while it waits to be decoded. */
  readonly bytes: number
  readonly load: () => Blob | Promise<Blob>
}

/** Something to put on the screen: a picture, or a film, which is another picture from time to time. */
export interface ShownImage extends PixelSize {
  /** Never used for another picture. */
  readonly id: number
  /** Null until the picture is decoded, and when it is lost. */
  readonly bitmap: ImageBitmap | null
  /** It could not be decoded, had to make room for others or is no longer used. */
  readonly lost: boolean
  /** One more uses it. */
  retain(): void
  /** One less does. When nobody is left it is gone. */
  release(): void
}

export interface StoredImage extends ShownImage {
  /** Its pixels as soon as they are there; null when that will never be. */
  loaded(): Promise<ImageBitmap | null>
}

export type Decode = (data: Blob) => Promise<ImageBitmap>

/** A frame of a film, which has the size of the first one. */
export interface FrameWork {
  /** Memory that it needs until it is made. */
  readonly bytes: number
  readonly make: (decode: Decode) => Promise<ImageBitmap>
  /** It has been made, or never will be: whatever it needed can go. */
  readonly done: () => void
}

export interface ImageStoreOptions {
  /** Memory for decoded pictures; the oldest go first when it runs out. */
  readonly maxBytes: number
  readonly decode?: Decode
}

/** The decoded pictures of all channels. An image starts with one user: call release() when it is no longer needed. */
export interface ImageStore {
  /** `changed` runs when the picture is there, and when it gets lost for another reason than release(). */
  add(source: ImageSource, changed: () => void): StoredImage
  /**
   * One more frame for the film that `image` belongs to: they go together, however old each of them is. Null when there
   * is no room for it, even without all the other pictures.
   */
  join(image: StoredImage, work: FrameWork, changed: () => void): StoredImage | null
}
const BYTES_PER_PIXEL = 4
/** What a picture costs besides its pixels, so that thousands of tiny ones count as well. */
const OVERHEAD = 8_192
const DECODERS = 2

const NOTHING = (): void => undefined
const decodeBlob: Decode = (data) => createImageBitmap(data)

const decodedBytes = ({ width, height }: PixelSize): number => width * height * BYTES_PER_PIXEL + OVERHEAD

/** Pictures that go together. */
interface Family {
  readonly entries: Set<Entry>
  bytes: number
  /** The first of them that was decoded. */
  origin: ImageBitmap | null
}

class Entry implements StoredImage {
  readonly id: number
  readonly width: number
  readonly height: number
  readonly family: Family
  readonly changed: () => void
  bitmap: ImageBitmap | null = null
  lost = false
  bytes: number
  private users = 1
  private waiting: ((bitmap: ImageBitmap | null) => void)[] = []
  private readonly unused: (entry: Entry) => void

  constructor(id: number, { width, height }: PixelSize, family: Family, bytes: number, changed: () => void, unused: (entry: Entry) => void) {
    this.id = id
    this.width = width
    this.height = height
    this.family = family
    this.bytes = bytes
    this.changed = changed
    this.unused = unused
  }

  retain(): void {
    this.users += 1
  }

  release(): void {
    this.users -= 1
    if (this.users === 0) this.unused(this)
  }

  loaded(): Promise<ImageBitmap | null> {
    if (this.lost || this.bitmap !== null) return Promise.resolve(this.bitmap)
    return new Promise((resolve) => { this.waiting.push(resolve) })
  }

  tellWaiting(): void {
    const { waiting } = this
    this.waiting = []
    for (const resolve of waiting) resolve(this.bitmap)
  }
}

class PictureStore implements ImageStore {
  private readonly maxBytes: number
  private readonly decode: Decode
  /** Oldest first. */
  private readonly families = new Set<Family>()
  /** Pictures that wait to be decoded. Each holds the whole encoded picture. */
  private readonly queue = new Map<Entry, Omit<FrameWork, 'bytes'>>()
  private busy = 0
  private bytes = 0
  private lastId = 0

  constructor({ maxBytes, decode = decodeBlob }: ImageStoreOptions) {
    this.maxBytes = maxBytes
    this.decode = decode
  }

  add(source: ImageSource, changed: () => void): StoredImage {
    const make = async (): Promise<ImageBitmap> => this.decode(await source.load())
    return this.enter({ entries: new Set(), bytes: 0, origin: null }, source, { bytes: source.bytes, make, done: NOTHING }, changed)
  }

  join(image: StoredImage, work: FrameWork, changed: () => void): StoredImage | null {
    // Nobody but this store makes them.
    if (!(image instanceof Entry) || image.lost) {
      work.done()
      return null
    }
    const entry = this.enter(image.family, image, work, changed)
    return entry.lost ? null : entry
  }

  private enter(family: Family, size: PixelSize, work: FrameWork, changed: () => void): Entry {
    this.lastId += 1
    const entry = new Entry(this.lastId, size, family, decodedBytes(size) + work.bytes, changed, (one) => { this.lose(one) })
    if (family.bytes + entry.bytes > this.maxBytes) {
      entry.lost = true
      work.done()
      return entry
    }
    family.entries.add(entry)
    this.families.add(family)
    this.count(entry, entry.bytes)
    this.makeRoom(family)
    // Those before it have been begun by the time it is its turn: it may wait for them.
    this.queue.set(entry, work)
    this.next()
    return entry
  }

  private count({ family }: Entry, bytes: number): void {
    family.bytes += bytes
    this.bytes += bytes
  }

  private makeRoom(kept: Family): void {
    for (const family of this.families) {
      if (this.bytes <= this.maxBytes) return
      if (family === kept) continue
      const [first] = family.entries
      for (const entry of family.entries) this.lose(entry)
      first?.changed()
    }
  }

  private next(): void {
    for (const [entry, { make, done }] of this.queue) {
      if (this.busy >= DECODERS) return
      this.queue.delete(entry)
      this.busy += 1
      void this.finish(entry, () => make(this.decode)).then(() => {
        done()
        this.busy -= 1
        this.next()
      })
    }
  }

  private async finish(entry: Entry, make: () => Promise<ImageBitmap>): Promise<void> {
    const bitmap = await make().catch(() => null)
    // Room was made and memory was counted for the size the file gave: one that decodes to another has lied.
    if (entry.lost || bitmap?.width !== entry.width || bitmap.height !== entry.height) {
      bitmap?.close()
      if (entry.lost) return
      this.lose(entry)
    } else {
      const { family } = entry
      family.origin ??= bitmap
      noteOrigin(bitmap, family.origin)
      entry.bitmap = bitmap
      // The encoded picture is gone.
      const bytes = decodedBytes(entry)
      this.count(entry, bytes - entry.bytes)
      entry.bytes = bytes
      entry.tellWaiting()
    }
    entry.changed()
  }

  private lose(entry: Entry): void {
    if (entry.lost) return
    const { family } = entry
    entry.lost = true
    entry.bitmap?.close()
    entry.bitmap = null
    this.count(entry, -entry.bytes)
    family.entries.delete(entry)
    if (family.entries.size === 0) this.families.delete(family)
    entry.tellWaiting()
    const work = this.queue.get(entry)
    this.queue.delete(entry)
    work?.done()
  }
}

export const createImageStore = (options: ImageStoreOptions): ImageStore => new PictureStore(options)

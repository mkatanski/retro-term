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

export interface StoredImage extends PixelSize {
  /** Never used for another picture. */
  readonly id: number
  /** Null until the picture is decoded, and when it is lost. */
  readonly bitmap: ImageBitmap | null
  /** It could not be decoded, had to make room for others or is no longer used. */
  readonly lost: boolean
}

export interface ImageStoreOptions {
  /** Memory for decoded pictures; the oldest go first when it runs out. */
  readonly maxBytes: number
  readonly decode?: (data: Blob) => Promise<ImageBitmap>
  readonly crop?: (bitmap: ImageBitmap, rect: PixelRect) => Promise<ImageBitmap>
}

/** The decoded pictures of all channels. An image starts with one user: call release() when it is no longer needed. */
export interface ImageStore {
  /** `changed` runs when the picture is there, and when it gets lost for another reason than release(). */
  add(source: ImageSource, changed: () => void): StoredImage
  /** A part of a picture that is already decoded, as a picture of its own. */
  crop(image: StoredImage, rect: PixelRect, changed: () => void): StoredImage
  retain(image: StoredImage): void
  release(image: StoredImage): void
}

interface Entry {
  readonly id: number
  readonly width: number
  readonly height: number
  bitmap: ImageBitmap | null
  lost: boolean
  users: number
  bytes: number
  readonly changed: () => void
}

const BYTES_PER_PIXEL = 4
/** What a picture costs besides its pixels, so that thousands of tiny ones count as well. */
const OVERHEAD = 4_096
const DECODERS = 2

const decodeBlob = (data: Blob): Promise<ImageBitmap> => createImageBitmap(data)
const cropBitmap = (bitmap: ImageBitmap, { x, y, width, height }: PixelRect): Promise<ImageBitmap> =>
  createImageBitmap(bitmap, x, y, width, height)

const decodedBytes = ({ width, height }: PixelSize): number => width * height * BYTES_PER_PIXEL + OVERHEAD

class PictureStore implements ImageStore {
  private readonly maxBytes: number
  private readonly decode: (data: Blob) => Promise<ImageBitmap>
  private readonly cut: (bitmap: ImageBitmap, rect: PixelRect) => Promise<ImageBitmap>
  /** Oldest first. */
  private readonly entries = new Map<number, Entry>()
  /** Pictures that wait to be decoded. Each holds the whole encoded picture. */
  private readonly queue = new Map<Entry, () => Promise<ImageBitmap>>()
  private busy = 0
  private bytes = 0
  private lastId = 0

  constructor({ maxBytes, decode = decodeBlob, crop = cropBitmap }: ImageStoreOptions) {
    this.maxBytes = maxBytes
    this.decode = decode
    this.cut = crop
  }

  add(source: ImageSource, changed: () => void): StoredImage {
    const entry = this.enter(source, source.bytes, changed)
    if (!entry.lost) {
      this.queue.set(entry, async () => this.decode(await source.load()))
      this.next()
    }
    return entry
  }

  crop(image: StoredImage, rect: PixelRect, changed: () => void): StoredImage {
    const entry = this.enter(rect, 0, changed)
    const { bitmap } = image
    if (bitmap === null) this.lose(entry)
    else void this.finish(entry, () => this.cutOut(bitmap, rect))
    return entry
  }

  retain(image: StoredImage): void {
    const entry = this.entries.get(image.id)
    if (entry !== undefined) entry.users += 1
  }

  release(image: StoredImage): void {
    const entry = this.entries.get(image.id)
    if (entry === undefined) return
    entry.users -= 1
    if (entry.users === 0) this.lose(entry)
  }

  private async cutOut(whole: ImageBitmap, rect: PixelRect): Promise<ImageBitmap> {
    const part = await this.cut(whole, rect)
    noteOrigin(part, whole)
    return part
  }

  private enter(size: PixelSize, waiting: number, changed: () => void): Entry {
    this.lastId += 1
    const entry: Entry = {
      id: this.lastId, width: size.width, height: size.height, bitmap: null, lost: false, users: 1, bytes: decodedBytes(size) + waiting, changed,
    }
    if (entry.bytes > this.maxBytes) entry.lost = true
    else {
      this.entries.set(entry.id, entry)
      this.bytes += entry.bytes
      this.makeRoom(entry)
    }
    return entry
  }

  private makeRoom(kept: Entry): void {
    for (const entry of this.entries.values()) {
      if (this.bytes <= this.maxBytes) return
      if (entry === kept) continue
      this.lose(entry)
      entry.changed()
    }
  }

  private next(): void {
    for (const [entry, make] of this.queue) {
      if (this.busy >= DECODERS) return
      this.queue.delete(entry)
      this.busy += 1
      void this.finish(entry, make).then(() => {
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
      entry.bitmap = bitmap
      // The encoded picture is gone.
      const bytes = decodedBytes(entry)
      this.bytes += bytes - entry.bytes
      entry.bytes = bytes
    }
    entry.changed()
  }

  private lose(entry: Entry): void {
    if (entry.lost) return
    entry.lost = true
    entry.bitmap?.close()
    entry.bitmap = null
    this.queue.delete(entry)
    if (this.entries.delete(entry.id)) this.bytes -= entry.bytes
  }
}

export const createImageStore = (options: ImageStoreOptions): ImageStore => new PictureStore(options)

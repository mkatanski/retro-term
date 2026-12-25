import { base64Reader } from './base64-reader'
import { Base64Stream } from './base64-stream'
import type { PictureDesk } from './file-pictures'
import type { ImageSource, PixelRect, StoredImage } from './image-store'
import { parseKittyControl, type KittyControl } from './kitty-control'
import { fitsLimits, MAX_BASE64_CHARACTERS } from './limits'
import { readPictureFile } from './picture-file'
import { kittyFrame, type PixelSize } from './picture-frame'
import type { Placement } from './placement'
import type { Placements } from './placements'
import { bitmapFile, inflate, withAlpha } from './raw-pixels'
import type { PayloadReader } from './stream-scanner'

export interface KittyDesk extends PictureDesk {
  readonly placements: Placements
  /** Text that makes something happen when the terminal gets there. */
  readonly mark: (deed: () => void) => string
  /** Position of the cursor on the screen. */
  readonly cursor: () => { readonly col: number; readonly row: number }
  /** Row of a placement on the screen. */
  readonly rowOf: (placement: Placement) => number
  readonly reply: (data: string) => void
}

interface Upload {
  readonly control: KittyControl
  /** Null for the frames of an animation behind the first, which are not shown. */
  readonly stream: Base64Stream | null
  readonly allowance: PayloadReader['allowance']
}

interface KnownImage {
  readonly number: number
  readonly image: StoredImage
}

type Outcome = { readonly source: ImageSource } | { readonly error: string }

const PNG = 100
const BYTES_PER_PIXEL: Readonly<Partial<Record<number, number>>> = { 24: 3, 32: 4 }
/** Ids handed out for programs that only give a number; far from where programs start counting. */
const FIRST_OWN_ID = 0x40000000
/** Names without a picture on the screen are cheap, but not free. */
const MAX_IMAGES = 1_024

const OK = 'OK'
const NOTHING = (): string => ''

/** A chunk repeats at most how much is still to come, how to answer and what it belongs to. */
const CHUNK_KEYS = new Set(['m', 'q', 'i', 'I', 'a'])

const continues = ({ keys, action }: KittyControl, upload: Upload): boolean =>
  (keys.has('m') || keys.size === 0) && [...keys].every((key) => CHUNK_KEYS.has(key)) && (!keys.has('a') || action === upload.control.action)

/** Checks everything that can be checked before the picture is decoded. */
function readUpload(control: KittyControl, stream: Base64Stream): Outcome {
  const { format, width, height, compression } = control
  const bytes = stream.take()
  if (compression !== '' && compression !== 'z') return { error: 'EINVAL:unknown compression' }
  if (format === PNG) {
    if (compression !== '') return { error: 'EINVAL:compressed files are not supported' }
    const file = readPictureFile(bytes)
    if (file === null) return { error: 'EBADPNG:not a picture this terminal can show' }
    return { source: { width: file.width, height: file.height, bytes: bytes.length, load: () => new Blob([bytes], { type: file.type }) } }
  }
  const depth = BYTES_PER_PIXEL[format]
  if (depth === undefined) return { error: 'EINVAL:unknown format' }
  if (!fitsLimits(width, height)) return { error: 'EINVAL:invalid image dimensions' }
  const length = width * height * depth
  const toFile = (data: Uint8Array<ArrayBuffer>): Blob =>
    bitmapFile({ width, height, pixels: depth === 3 ? withAlpha(data) : data.subarray(0, length) })
  if (compression === 'z') return { source: { width, height, bytes: bytes.length, load: async () => toFile(await inflate(bytes, length)) } }
  if (bytes.length < length) return { error: `ENODATA:insufficient image data: ${bytes.length} < ${length}` }
  return { source: { width, height, bytes: bytes.length, load: () => toFile(bytes.subarray(0, length)) } }
}

function cropOf({ x, y, cropWidth, cropHeight }: KittyControl, { width, height }: PixelSize): PixelRect | null {
  const left = Math.min(x, width - 1)
  const top = Math.min(y, height - 1)
  const rect = {
    x: left, y: top, width: Math.min(width - left, cropWidth === 0 ? width : cropWidth), height: Math.min(height - top, cropHeight === 0 ? height : cropHeight),
  }
  return rect.width === width && rect.height === height ? null : rect
}

/** Pictures in the kitty graphics protocol, with the data in the stream: files and shared memory are never touched. */
export class KittyPictures {
  private readonly desk: KittyDesk
  private readonly images = new Map<number, KnownImage>()
  private upload: Upload | null = null
  private lastOwnId = FIRST_OWN_ID

  constructor(desk: KittyDesk) {
    this.desk = desk
  }

  open(header: string): PayloadReader {
    const control = parseKittyControl(header)
    if (this.upload !== null && continues(control, this.upload)) return this.readChunk(this.upload, control.more)
    this.upload = null
    if (['t', 'T', 'q', 'f'].includes(control.action)) {
      const refusal = control.medium === 'd' ? this.refusal(control) : 'EINVAL:only direct transmission is supported'
      if (refusal !== null) return this.discard(() => this.answer(control, refusal))
      this.upload = { control, stream: control.action === 'f' ? null : new Base64Stream(), allowance: { left: MAX_BASE64_CHARACTERS } }
      return this.readChunk(this.upload, control.more)
    }
    return this.discard(() => this.obey(control))
  }

  /** Forgets every name and what is still on its way. */
  reset(): void {
    for (const { image } of this.images.values()) this.desk.store.release(image)
    this.images.clear()
    this.upload = null
  }

  private readChunk(upload: Upload, more: boolean): PayloadReader {
    return base64Reader({
      ...upload,
      end: () => {
        if (more) return ''
        this.upload = null
        return this.receive(upload)
      },
      drop: () => {
        this.upload = null
        return ''
      },
    })
  }

  /** For commands that carry no data worth reading. */
  private discard(end: () => string): PayloadReader {
    return base64Reader({ stream: null, allowance: { left: MAX_BASE64_CHARACTERS }, end, drop: NOTHING })
  }

  private refusal({ image, number, isVirtual, isRelative }: KittyControl): string | null {
    if (image > 0 && number > 0) return 'EINVAL:image id and number exclude each other'
    return isVirtual || isRelative ? 'EINVAL:only placements at the cursor are supported' : null
  }

  private obey(control: KittyControl): string {
    const { action } = control
    if (action === 'p') return this.show(control)
    if (action === 'd') return this.delete(control)
    return action === 'a' || action === 'c' ? '' : this.answer(control, 'EINVAL:unknown action')
  }

  private receive({ control, stream }: Upload): string {
    // Only the first frame of an animation is shown. The others are accepted, so that the program goes on.
    if (stream === null) return this.answer(control, OK)
    const outcome = readUpload(control, stream)
    if ('error' in outcome) return this.answer(control, outcome.error)
    if (control.action === 'q') return this.answer(control, OK)
    const { store, changed } = this.desk
    const image = store.add(outcome.source, changed)
    if (control.image === 0 && control.number === 0) return control.action === 'T' ? this.placeAt(control, image, 0) : this.release(image)
    const id = control.image > 0 ? control.image : this.ownId()
    const replaced = this.name(id, { image, number: control.number })
    return replaced + (control.action === 'T' ? this.placeAt(control, image, id) : '') + this.answer({ ...control, image: id }, OK)
  }

  private release(image: StoredImage): string {
    this.desk.store.release(image)
    return ''
  }

  private ownId(): number {
    do this.lastOwnId += 1
    while (this.images.has(this.lastOwnId))
    return this.lastOwnId
  }

  /** A new picture under a known name takes the old one off the screen. */
  private name(id: number, known: KnownImage): string {
    const isKnown = this.images.has(id)
    this.forget(id)
    this.images.set(id, known)
    for (const oldest of [...this.images.keys()].slice(0, Math.max(0, this.images.size - MAX_IMAGES))) this.forget(oldest)
    return isKnown ? this.removal(({ request }) => request.name?.image === id && request.image !== known.image, false) : ''
  }

  private forget(id: number): void {
    const known = this.images.get(id)
    if (known === undefined) return
    this.images.delete(id)
    this.desk.store.release(known.image)
  }

  private find({ image, number }: KittyControl): [number, KnownImage] | null {
    const found = image > 0
      ? [...this.images].find(([id]) => id === image)
      : [...this.images].findLast(([, known]) => number > 0 && known.number === number)
    return found?.[1].image.lost === false ? found : null
  }

  private show(control: KittyControl): string {
    const found = this.find(control)
    const refusal = this.refusal(control) ?? (found === null ? 'ENOENT:no such image' : null)
    if (found === null || refusal !== null) return this.answer(control, refusal ?? OK)
    const [id, { image }] = found
    return this.placeAt(control, image, id) + this.answer({ ...control, image: id }, OK)
  }

  private placeAt(control: KittyControl, image: StoredImage, id: number): string {
    const { cols, rows, offsetX: x, offsetY: y, staysPut, z, placement } = control
    const source = cropOf(control, image)
    return this.desk.place({
      image, source, z, shrinks: false, cursor: staysPut ? 'stay' : 'right',
      frame: kittyFrame(source ?? image, { cols, rows, x, y }, this.desk.screen()),
      name: id === 0 ? null : { image: id, placement },
    })
  }

  /** Capital letters free the picture as well. */
  private delete(control: KittyControl): string {
    const { target } = control
    const selector = target.toLowerCase()
    const isMeant = this.selection(selector, control)
    if (isMeant === null) return ''
    const frees = target !== selector
    if (frees && control.placement === 0) {
      const { x, y } = control
      const id = this.find(control)?.[0]
      for (const known of [...this.images.keys()]) {
        if (selector === 'a' || ((selector === 'i' || selector === 'n') && known === id) || (selector === 'r' && known >= x && known <= y)) this.forget(known)
      }
    }
    return this.removal(isMeant, frees)
  }

  private selection(selector: string, control: KittyControl): ((placement: Placement) => boolean) | null {
    const { placements, cursor, rowOf } = this.desk
    const { image, placement, x, y, z } = control
    const covers = ({ spot }: Placement, col: number): boolean => col >= spot.col && col < spot.col + spot.cols
    const reaches = (candidate: Placement, row: number): boolean =>
      placements.isOnActiveScreen(candidate) && row >= rowOf(candidate) && row < rowOf(candidate) + candidate.spot.rows
    const isPlacement = ({ request: { name } }: Placement): boolean => placement === 0 || name?.placement === placement
    if (selector === 'a') return (candidate) => placements.isOnActiveScreen(candidate)
    if (selector === 'i') return (candidate) => candidate.request.name?.image === image && image > 0 && isPlacement(candidate)
    if (selector === 'n') {
      const id = this.find({ ...control, image: 0 })?.[0]
      return (candidate) => id !== undefined && candidate.request.name?.image === id && isPlacement(candidate)
    }
    if (selector === 'c') return (candidate) => covers(candidate, cursor().col) && reaches(candidate, cursor().row)
    if (selector === 'p') return (candidate) => covers(candidate, x - 1) && reaches(candidate, y - 1)
    if (selector === 'q') return (candidate) => covers(candidate, x - 1) && reaches(candidate, y - 1) && candidate.request.z === z
    if (selector === 'x') return (candidate) => covers(candidate, x - 1) && placements.isOnActiveScreen(candidate)
    if (selector === 'y') return (candidate) => reaches(candidate, y - 1)
    if (selector === 'z') return (candidate) => candidate.request.z === z && placements.isOnActiveScreen(candidate)
    if (selector === 'r') return ({ request: { name } }) => name !== null && name.image >= x && name.image <= y
    return null
  }

  private removal(isMeant: (placement: Placement) => boolean, frees: boolean): string {
    const { placements, mark } = this.desk
    return mark(() => {
      for (const { request: { name, image } } of placements.remove(isMeant)) {
        if (!frees || name === null || placements.has((other) => other.request.name?.image === name.image)) continue
        if (this.images.get(name.image)?.image === image) this.forget(name.image)
      }
    })
  }

  /** Answers in turn with everything else the terminal is asked: programs wait for the reply to a later question. */
  private answer({ quiet, image, number, placement }: KittyControl, message: string): string {
    if ((image === 0 && number === 0) || quiet >= 2 || (quiet === 1 && message === OK)) return ''
    const names = [...(image > 0 ? [`i=${image}`] : []), ...(number > 0 ? [`I=${number}`] : []), ...(placement > 0 ? [`p=${placement}`] : [])]
    return this.desk.mark(() => { this.desk.reply(`\x1b_G${names.join(',')};${message}\x1b\\`) })
  }
}

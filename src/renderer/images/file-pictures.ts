import { base64Reader } from './base64-reader'
import { Base64Stream } from './base64-stream'
import type { ImageStore } from './image-store'
import { MAX_BASE64_CHARACTERS } from './limits'
import { readPictureFile } from './picture-file'
import { fileFrame, parseLength, type PixelSize, type ScreenSize } from './picture-frame'
import type { PlaceRequest } from './placement'
import { bitmapFile } from './raw-pixels'
import type { PayloadReader } from './stream-scanner'
import { readTiff } from './tiff-file'

export interface PictureDesk {
  readonly store: ImageStore
  /** What the terminal has now; the picture's size in cells is settled when its sequence ends. */
  readonly screen: () => ScreenSize
  readonly place: (request: PlaceRequest) => string
  readonly changed: () => void
}

type FileArguments = ReadonlyMap<string, string>

interface Upload {
  readonly arguments: FileArguments
  readonly stream: Base64Stream
  readonly allowance: PayloadReader['allowance']
}

const NOTHING = (): string => ''

const parseArguments = (header: string): FileArguments =>
  new Map(header.split(';').flatMap((part): [string, string][] => {
    const equals = part.indexOf('=')
    return equals < 0 ? [] : [[part.slice(0, equals), part.slice(equals + 1)]]
  }))

const newUpload = (header: string): Upload =>
  ({ arguments: parseArguments(header), stream: new Base64Stream(), allowance: { left: MAX_BASE64_CHARACTERS } })

function openPicture(bytes: Uint8Array<ArrayBuffer>): (PixelSize & { readonly load: () => Blob }) | null {
  const file = readPictureFile(bytes)
  if (file !== null) return { ...file, load: () => new Blob([bytes], { type: file.type }) }
  const tiff = readTiff(bytes)
  return tiff && { width: tiff.width, height: tiff.height, load: () => bitmapFile({ ...tiff, pixels: tiff.pixels() }) }
}

/** Pictures in the iTerm2 protocol: OSC 1337 File, whole or in parts. Downloads are not accepted: nothing is ever written. */
export class FilePictures {
  private readonly desk: PictureDesk
  private upload: Upload | null = null

  constructor(desk: PictureDesk) {
    this.desk = desk
  }

  whole(header: string): PayloadReader {
    const upload = newUpload(header)
    return base64Reader({ ...upload, end: () => this.show(upload), drop: NOTHING })
  }

  begin(header: string): PayloadReader {
    const upload = newUpload(header)
    this.upload = upload
    return base64Reader({ ...upload, end: NOTHING, drop: () => this.abandon() })
  }

  part(): PayloadReader {
    const upload = this.upload ?? newUpload('')
    return base64Reader({ ...upload, end: NOTHING, drop: () => this.abandon() })
  }

  finish(): PayloadReader {
    const { upload } = this
    this.upload = null
    return { allowance: { left: 0 }, read: (_, from) => from, end: () => (upload === null ? '' : this.show(upload)), drop: NOTHING }
  }

  /** Forgets a picture that is still on its way. */
  reset(): void {
    this.upload = null
  }

  private abandon(): string {
    this.upload = null
    return ''
  }

  private show({ arguments: args, stream }: Upload): string {
    if (args.get('inline') !== '1') return ''
    const bytes = stream.take()
    const file = openPicture(bytes)
    if (file === null) return ''
    const { store, screen, place, changed } = this.desk
    const size = { width: parseLength(args.get('width')), height: parseLength(args.get('height')), keepsShape: args.get('preserveAspectRatio') !== '0' }
    const image = store.add({ ...file, bytes: bytes.length }, changed)
    return place({
      image, source: null, frame: fileFrame(file, size, screen()), shrinks: true, z: 0, name: null,
      cursor: args.get('doNotMoveCursor') === '1' ? 'stay' : 'right',
    })
  }
}

import type { ScreenImage } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { createTestSession, type TestSession } from '../terminal/testing'
import { createImageLayer, type ImageLayer } from './image-layer'
import { createImageStore, type ImageStore, type PixelRect } from './image-store'

/** Stands in for a decoded picture in tests, which run without a browser. */
export class FakeBitmap implements ImageBitmap {
  readonly width: number
  readonly height: number
  /** The part of another bitmap it was cut from. */
  readonly cut: PixelRect | null
  closed = false

  constructor(width: number, height: number, cut: PixelRect | null = null) {
    this.width = width
    this.height = height
    this.cut = cut
  }

  close(): void {
    this.closed = true
  }
}

export const cropFake = (_: ImageBitmap, rect: PixelRect): Promise<ImageBitmap> =>
  Promise.resolve(new FakeBitmap(rect.width, rect.height, rect))

/** Lets everything that is already decided happen. */
export const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

const FILE_HEADER = 26

/** The first bytes of a PNG file of the given size, which is all the terminal looks at. */
export function pngHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(FILE_HEADER)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

export const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64')

/** Takes the size from the header, as a decoder would. */
async function decodeHeader(file: Blob): Promise<ImageBitmap> {
  const view = new DataView(await file.arrayBuffer())
  return file.type === 'image/bmp'
    ? new FakeBitmap(view.getInt32(18, true), -view.getInt32(22, true))
    : new FakeBitmap(view.getUint32(16), view.getUint32(20))
}

const ESC = '\x1b'

export const itermPicture = (width: number, height: number, args = ''): string =>
  `${ESC}]1337;File=inline=1;${args}:${base64(pngHeader(width, height))}\x07`

export const kittyPicture = (width: number, height: number, control = ''): string =>
  `${ESC}_Gf=100,${control};${base64(pngHeader(width, height))}${ESC}\\`

/** One full-size black sixel band after another. */
export function sixelPicture(width: number, height: number): string {
  const bands = Array.from({ length: Math.ceil(height / 6) }, (_, index) =>
    `!${width}${String.fromCharCode(0x3f + 2 ** Math.min(6, height - index * 6) - 1)}`)
  return `${ESC}Pq"1;1;${width};${height}#0${bands.join('-')}${ESC}\\`
}

type TiffEntry = readonly [tag: number, type: 3 | 4, count: number, value: number]

interface TiffOptions {
  readonly littleEndian?: boolean
  readonly pixels?: readonly number[]
  readonly change?: readonly TiffEntry[]
}

/** 2 x 1 px, laid out as chafa does: header, pixels, directory. */
export function tiffFile({ littleEndian = true, pixels = [255, 0, 0, 255, 0, 0, 255, 128], change = [] }: TiffOptions = {}): Uint8Array<ArrayBuffer> {
  const entries = new Map<number, TiffEntry>()
  const standard: readonly TiffEntry[] = [
    [256, 4, 1, 2], [257, 4, 1, 1], [258, 3, 4, 0], [262, 3, 1, 2], [273, 4, 1, 8], [274, 3, 1, 1], [277, 3, 1, 4], [278, 4, 1, 1], [279, 4, 1, pixels.length], [284, 3, 1, 1], [338, 3, 1, 2],
  ]
  for (const entry of [...standard, ...change]) entries.set(entry[0], entry)
  const directory = 8 + pixels.length
  const depths = directory + 2 + entries.size * 12 + 4
  const view = new DataView(new ArrayBuffer(depths + 8))
  view.setUint16(0, littleEndian ? 0x4949 : 0x4d4d)
  view.setUint16(2, 42, littleEndian)
  view.setUint32(4, directory, littleEndian)
  const file = new Uint8Array(view.buffer)
  file.set(pixels, 8)
  view.setUint16(directory, entries.size, littleEndian)
  ;[...entries.values()].forEach(([tag, type, count, value], index) => {
    const at = directory + 2 + index * 12
    view.setUint16(at, tag, littleEndian)
    view.setUint16(at + 2, type, littleEndian)
    view.setUint32(at + 4, count, littleEndian)
    if (tag === 258 && count > 2) view.setUint32(at + 8, value === 0 ? depths : value, littleEndian)
    else if (type === 3) view.setUint16(at + 8, value, littleEndian)
    else view.setUint32(at + 8, value, littleEndian)
  })
  for (let index = 0; index < 4; index += 1) view.setUint16(depths + index * 2, 8, littleEndian)
  return file
}

export interface PictureSession extends Omit<TestSession, 'feed' | 'frame'> {
  readonly layer: ImageLayer
  readonly store: ImageStore
  readonly metrics: () => GridMetrics
  /** Passes output through the layer and waits until it is parsed and every picture in it is decoded. */
  readonly feed: (data: string) => Promise<void>
  /** Pictures on the screen now, with the slow scan over. */
  readonly pictures: () => Promise<readonly ScreenImage[]>
  /** The same as `[col, row, cols, rows]`. */
  readonly spots: () => Promise<number[][]>
  readonly cursor: () => [number, number]
  readonly changes: { count: number }
}

export interface PictureSessionOptions {
  readonly cols?: number
  readonly rows?: number
  readonly scrollback?: number
  readonly maxBytes?: number
  readonly decode?: (data: Blob) => Promise<ImageBitmap>
}

/** Cells of 10 x 20 device px on a display with two device px per CSS px. */
export const CELL = { width: 5, height: 10, dpr: 2 }

export function createPictureSession({ cols = 40, rows = 10, scrollback = 100, maxBytes = 256e6, decode = decodeHeader }: PictureSessionOptions = {}): PictureSession {
  const test = createTestSession(cols, rows, scrollback)
  const { session, clock } = test
  const { engine } = session
  const changes = { count: 0 }
  const store = createImageStore({ maxBytes, decode, crop: cropFake })
  const layer = createImageLayer({
    store, engine, cell: () => CELL, now: () => clock.time, reply: (data) => { session.send(data) }, onChange: () => { changes.count += 1 },
  })
  const metrics = (): GridMetrics => (
    { cols: engine.cols, rows: engine.rows, cellWidth: CELL.width, cellHeight: CELL.height, originX: 0, originY: 0 }
  )
  const pictures = async (): Promise<readonly ScreenImage[]> => {
    // The first look may start cutting pieces out, the second one gets them.
    layer.visible(clock.time, metrics(), true)
    await settle()
    return layer.visible(clock.time, metrics(), true)
  }
  return {
    ...test, layer, store, metrics, pictures, changes,
    feed: async (data) => {
      await test.feed(layer.receive(data))
      for (let round = 0; round < 6; round += 1) await settle()
    },
    spots: async () => (await pictures()).map(({ x, y, width, height }) => [x / CELL.width, y / CELL.height, width / CELL.width, height / CELL.height]),
    cursor: () => [engine.buffer.active.cursorX, engine.buffer.active.cursorY],
  }
}

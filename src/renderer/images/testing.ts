import { expect, onTestFinished, vi } from 'vitest'
import type { ScreenImage } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { createTestSession, type TestSession } from '../terminal/testing'
import type { Compose, Layer } from './frame-composer'
import type { MayChange } from './frame-guard'
import type { MeasureLight } from './frame-light'
import { createImageLayer, type ImageLayer } from './image-layer'
import { createImageStore, type ImageStore } from './image-store'
import type { PictureFiles } from './picture-files'
import type { PictureLook } from './picture-screen'

/** Stands in for a decoded picture in tests, which run without a browser. */
export class FakeBitmap implements ImageBitmap {
  readonly width: number
  readonly height: number
  /** 0 for black to 255 for white, all over. */
  readonly light: number
  /** What it was made of. */
  readonly layers: readonly Layer[]
  closed = false

  constructor(width: number, height: number, light = 0, layers: readonly Layer[] = []) {
    this.width = width
    this.height = height
    this.light = light
    this.layers = layers
  }

  close(): void {
    this.closed = true
  }
}

const lightOf = (bitmap: ImageBitmap | undefined): number => (bitmap instanceof FakeBitmap ? bitmap.light : 0)

/** The last picture that was laid over the others counts, whatever its size. */
const composeFake: Compose = ({ width, height }, _, layers) => new FakeBitmap(width, height, lightOf(layers.at(-1)?.bitmap), layers)

const measureFake: MeasureLight = (bitmap, { cols, rows }) => ({ cols, rows, levels: new Float32Array(cols * rows).fill(lightOf(bitmap) / 255) })

/** Lets everything that is already decided happen. */
export const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

const FILE_HEADER = 26

/** The first bytes of a PNG file of the given size, which is all the terminal looks at. The light is only for the tests. */
export function pngHeader(width: number, height: number, light = 0): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(FILE_HEADER)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  view.setUint8(24, light)
  return bytes
}

export const base64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64')

/** Takes the size from the header, as a decoder would. */
async function decodeHeader(file: Blob): Promise<ImageBitmap> {
  const view = new DataView(await file.arrayBuffer())
  return file.type === 'image/bmp'
    ? new FakeBitmap(view.getInt32(18, true), -view.getInt32(22, true))
    : new FakeBitmap(view.getUint32(16), view.getUint32(20), view.byteLength > 24 ? view.getUint8(24) : 0)
}

const ESC = '\x1b'

export const itermPicture = (width: number, height: number, args = '', light = 0): string =>
  `${ESC}]1337;File=inline=1;${args}:${base64(pngHeader(width, height, light))}\x07`

export const kittyPicture = (width: number, height: number, control = '', light = 0): string =>
  `${ESC}_Gf=100,${control};${base64(pngHeader(width, height, light))}${ESC}\\`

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
  /** Pictures on the screen now. */
  readonly see: (look?: Partial<PictureLook>) => readonly ScreenImage[]
  /** The same with the slow scan over. */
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
  readonly mayChange?: MayChange
  readonly files?: Partial<PictureFiles>
}

/** Cells of 10 x 20 device px on a display with two device px per CSS px. */
export const CELL = { width: 5, height: 10, dpr: 2 }

/** Without the slow scan. */
export const AT_ONCE: PictureLook = { instantly: true, still: false, isMonochrome: true }
/** With it. */
export const SCANNED: PictureLook = { ...AT_ONCE, instantly: false }

const NO_FILES: PictureFiles = {
  reads: (medium) => medium === 'd',
  refusal: ({ medium }) => (medium === 'd' ? null : 'EINVAL:unsupported medium'),
  read: () => Promise.reject(new Error('there are no files')),
}

export function createPictureSession(options: PictureSessionOptions = {}): PictureSession {
  const { cols = 40, rows = 10, scrollback = 100, maxBytes = 256e6, decode = decodeHeader, mayChange = () => true, files = {} } = options
  const test = createTestSession(cols, rows, scrollback)
  const { session, clock } = test
  const { engine } = session
  const changes = { count: 0 }
  const store = createImageStore({ maxBytes, decode })
  const layer = createImageLayer({
    store, engine, cell: () => CELL, now: () => clock.time, reply: (data) => { session.send(data) }, onChange: () => { changes.count += 1 },
    compose: composeFake, rest: () => Promise.resolve(), measure: measureFake, mayChange, files: { ...NO_FILES, ...files },
  })
  const metrics = (): GridMetrics => (
    { cols: engine.cols, rows: engine.rows, cellWidth: CELL.width, cellHeight: CELL.height, originX: 0, originY: 0 }
  )
  const see = (look: Partial<PictureLook> = {}): readonly ScreenImage[] => layer.visible(clock.time, metrics(), { ...AT_ONCE, ...look })
  const pictures = async (): Promise<readonly ScreenImage[]> => {
    await settle()
    return see()
  }
  return {
    ...test, layer, store, metrics, see, pictures, changes,
    feed: async (data) => {
      const passedOn = vi.fn<(text: string) => void>()
      layer.receive(data, passedOn)
      await vi.waitFor(() => { expect(passedOn).toHaveBeenCalledTimes(1) }, { interval: 1 })
      await test.feed(passedOn.mock.calls[0]?.[0] ?? '')
      for (let round = 0; round < 6; round += 1) await settle()
    },
    spots: async () => (await pictures()).map(({ x, y, width, height }) => [x / CELL.width, y / CELL.height, width / CELL.width, height / CELL.height]),
    cursor: () => [engine.buffer.active.cursorX, engine.buffer.active.cursorY],
  }
}

/** One that is gone when the test is over. */
export function setUp(options?: PictureSessionOptions): PictureSession {
  const session = createPictureSession(options)
  onTestFinished(() => {
    session.layer.dispose()
    session.session.dispose()
  })
  return session
}

/** A size in pixels of the picture, one of which is one device pixel unless the picture is scaled. */
export interface PixelSize {
  readonly width: number
  readonly height: number
}

export interface ScreenSize {
  readonly cols: number
  readonly rows: number
  /** Device px. */
  readonly cell: PixelSize
}

/** The cells a picture takes up and where it lies in them. In cells, so it follows the size of the letters. */
export interface PictureFrame {
  readonly cols: number
  readonly rows: number
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export type Length = { readonly unit: 'auto' } | { readonly unit: 'cells' | 'px' | 'percent'; readonly value: number }

/** The size an iTerm2 sequence asks for. */
export interface FileSize {
  readonly width: Length
  readonly height: Length
  readonly keepsShape: boolean
}

/** Several screens of the smallest letters; more could only be meant to fill the scrollback. */
const MAX_CELLS = 512
const LENGTH = /^(\d{1,5})(px|%)?$/

export function parseLength(text: string | undefined): Length {
  const [, digits, unit] = LENGTH.exec(text ?? '') ?? []
  const value = Number(digits ?? 0)
  if (value === 0) return { unit: 'auto' }
  return { unit: unit === 'px' ? 'px' : unit === '%' ? 'percent' : 'cells', value }
}

/** Whole cells for a length. The margin keeps rounding errors from adding one. */
const cellsFor = (length: number): number => Math.max(1, Math.ceil(length - 1e-6))

const frame = (width: number, height: number, left = 0, top = 0): PictureFrame =>
  ({ cols: cellsFor(left + width), rows: cellsFor(top + height), left, top, width, height })

const inCells = (length: Length, cell: number, screen: number): number | null => {
  if (length.unit === 'auto') return null
  if (length.unit === 'percent') return (screen * Math.min(100, length.value)) / 100
  return length.unit === 'px' ? length.value / cell : length.value
}

/** Same shape, scaled down by whatever keeps it within the limits. */
function shrunk(picture: PictureFrame, maxCols: number, maxRows: number): PictureFrame {
  const scale = Math.min(1, maxCols / Math.max(picture.width, picture.cols), maxRows / Math.max(picture.height, picture.rows))
  if (scale === 1) return picture
  const width = picture.width * scale
  const height = picture.height * scale
  return { ...frame(width, height), cols: cellsFor(Math.max(width, picture.cols * scale)), rows: cellsFor(Math.max(height, picture.rows * scale)) }
}

/** The picture as it fits into fewer columns. */
export const narrowed = (picture: PictureFrame, cols: number): PictureFrame => shrunk(picture, cols, MAX_CELLS)

/** Follows iTerm2: a side that is not given comes from the other one, and nothing is wider than the screen. */
export function fileFrame(picture: PixelSize, size: FileSize, { cols, rows, cell }: ScreenSize): PictureFrame {
  const natural = { width: picture.width / cell.width, height: picture.height / cell.height }
  const width = inCells(size.width, cell.width, cols)
  const height = inCells(size.height, cell.height, rows)
  if (width === null && height === null) {
    const scale = Math.min(1, cols / natural.width, Math.max(1, rows - 1) / natural.height)
    return frame(natural.width * scale, natural.height * scale)
  }
  const shape = natural.width / natural.height
  if (width === null || height === null) {
    const wide = width ?? (height ?? 1) * shape
    return shrunk(frame(wide, height ?? wide / shape), cols, MAX_CELLS)
  }
  const box = frame(width, height)
  if (!size.keepsShape) return shrunk(box, cols, MAX_CELLS)
  const scale = Math.min(width / natural.width, height / natural.height)
  return shrunk({ ...box, width: natural.width * scale, height: natural.height * scale }, cols, MAX_CELLS)
}

/** One pixel for each of the picture's. What does not fit is cut off at the edge of the screen. */
export function naturalFrame(picture: PixelSize, { cell }: ScreenSize): PictureFrame {
  return frame(picture.width / cell.width, picture.height / cell.height)
}

/** The picture in the middle of a box of whole cells, as large as its shape allows. */
export function fittedFrame(picture: PixelSize, { cols, rows }: Pick<PictureFrame, 'cols' | 'rows'>, { cell }: ScreenSize): PictureFrame {
  const scale = Math.min((cols * cell.width) / picture.width, (rows * cell.height) / picture.height)
  const [width, height] = [(picture.width * scale) / cell.width, (picture.height * scale) / cell.height]
  return { cols, rows, left: (cols - width) / 2, top: (rows - height) / 2, width, height }
}

export interface KittySize {
  /** Cells to scale the picture to; 0 when not given. */
  readonly cols: number
  readonly rows: number
  /** Device px inside the first cell. */
  readonly x: number
  readonly y: number
}

export function kittyFrame(picture: PixelSize, size: KittySize, { cell }: ScreenSize): PictureFrame {
  const left = Math.min(size.x, cell.width - 1) / cell.width
  const top = Math.min(size.y, cell.height - 1) / cell.height
  const shape = picture.width / cell.width / (picture.height / cell.height)
  const cols = Math.min(size.cols, MAX_CELLS)
  const rows = Math.min(size.rows, MAX_CELLS)
  if (cols > 0 && rows > 0) return { ...frame(cols, rows, left, top), cols, rows }
  if (cols > 0) return shrunk(frame(cols, cols / shape, left, top), Infinity, MAX_CELLS)
  if (rows > 0) return frame(rows * shape, rows, left, top)
  return shrunk(frame(picture.width / cell.width, picture.height / cell.height, left, top), Infinity, MAX_CELLS)
}

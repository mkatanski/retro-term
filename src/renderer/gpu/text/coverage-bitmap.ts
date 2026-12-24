/** How much of each device pixel a glyph covers, 0..255, row by row. */
export interface CoverageBitmap {
  readonly width: number
  readonly height: number
  readonly data: Uint8Array
}

const FULL = 255
const LIT = 128
/** Samples per pixel and axis for shapes with slanted or curved edges. */
const SAMPLES = 8

export function createBitmap(width: number, height: number): CoverageBitmap {
  return { width, height, data: new Uint8Array(width * height) }
}

/** Fills whole pixels from (left, top) up to but not including (right, bottom). */
export function fillRect(bitmap: CoverageBitmap, left: number, top: number, right: number, bottom: number): void {
  const from = Math.max(0, left)
  const to = Math.min(bitmap.width, right)
  if (to <= from) return
  for (let y = Math.max(0, top); y < Math.min(bitmap.height, bottom); y++) {
    bitmap.data.fill(FULL, y * bitmap.width + from, y * bitmap.width + to)
  }
}

/** Adds every point for which `inside` holds, with smooth edges. */
export function fillShape(bitmap: CoverageBitmap, inside: (x: number, y: number) => boolean): void {
  for (let y = 0; y < bitmap.height; y++) {
    for (let x = 0; x < bitmap.width; x++) {
      let hits = 0
      for (let sample = 0; sample < SAMPLES * SAMPLES; sample++) {
        const dx = ((sample % SAMPLES) + 0.5) / SAMPLES
        const dy = (Math.floor(sample / SAMPLES) + 0.5) / SAMPLES
        if (inside(x + dx, y + dy)) hits++
      }
      const index = y * bitmap.width + x
      bitmap.data[index] = Math.max(bitmap.data[index] ?? 0, Math.round((hits * FULL) / SAMPLES ** 2))
    }
  }
}

/** Averages `factor` x `factor` blocks; incomplete blocks at the right and bottom are dropped. */
export function downsample(source: CoverageBitmap, factor: number): CoverageBitmap {
  const result = createBitmap(Math.floor(source.width / factor), Math.floor(source.height / factor))
  for (let y = 0; y < result.height; y++) {
    for (let x = 0; x < result.width; x++) {
      let sum = 0
      for (let row = y * factor; row < (y + 1) * factor; row++) {
        const start = row * source.width + x * factor
        for (let index = start; index < start + factor; index++) sum += source.data[index] ?? 0
      }
      result.data[y * result.width + x] = Math.round(sum / factor ** 2)
    }
  }
  return result
}

export interface CroppedBitmap {
  readonly bitmap: CoverageBitmap
  readonly left: number
  readonly top: number
}

export function cropBitmap(source: CoverageBitmap): CroppedBitmap {
  let [left, top, right, bottom] = [source.width, source.height, 0, 0]
  source.data.forEach((coverage, index) => {
    if (coverage === 0) return
    const x = index % source.width
    const y = Math.floor(index / source.width)
    left = Math.min(left, x)
    right = Math.max(right, x + 1)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y + 1)
  })
  if (right <= left) return { bitmap: createBitmap(0, 0), left: 0, top: 0 }
  const bitmap = createBitmap(right - left, bottom - top)
  for (let y = 0; y < bitmap.height; y++) {
    const start = (top + y) * source.width + left
    bitmap.data.set(source.data.subarray(start, start + bitmap.width), y * bitmap.width)
  }
  return { bitmap, left, top }
}

/** Widens every stroke to the right by up to `smear` px but leaves `minGap` px before the next one. */
export function smearRight(source: CoverageBitmap, smear: number, minGap: number): CoverageBitmap {
  const { width, height } = source
  const result: CoverageBitmap = { width, height, data: source.data.slice() }
  for (let y = 0; y < height; y++) {
    const row = source.data.subarray(y * width, (y + 1) * width)
    const isLit = (x: number): boolean => (row[x] ?? 0) >= LIT
    for (let end = 0; end < width; end++) {
      if (!isLit(end) || isLit(end + 1)) continue
      let next = end + 1
      while (next < width && !isLit(next)) next++
      const reach = next < width ? Math.min(smear, next - end - 1 - minGap) : smear
      if (reach <= 0) continue
      const edge = row[end + 1] ?? 0
      result.data.fill(FULL, y * width + end + 1, y * width + Math.min(width, end + 1 + reach))
      const soft = end + 1 + reach
      if (soft < width) result.data[y * width + soft] = Math.max(row[soft] ?? 0, edge)
    }
  }
  return result
}

/**
 * Leans the glyph by shifting rows sideways in whole px. Rows move in groups of `groupSize` counted from
 * `pivot`, so a pixel font keeps its pixels.
 */
export function shearRows(source: CoverageBitmap, pivot: number, groupSize: number, slope: number): CoverageBitmap {
  const { width, height } = source
  const result = createBitmap(width, height)
  for (let y = 0; y < height; y++) {
    const shift = Math.round(Math.ceil((pivot - y) / groupSize) * groupSize * slope)
    for (let x = Math.max(0, shift); x < Math.min(width, width + shift); x++) {
      result.data[y * width + x] = source.data[y * width + x - shift] ?? 0
    }
  }
  return result
}

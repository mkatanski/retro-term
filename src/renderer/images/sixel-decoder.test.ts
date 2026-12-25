import { describe, expect, it } from 'vitest'
import { fromHls } from './sixel-colors'
import { SixelDecoder } from './sixel-decoder'

function decode(...pieces: string[]): { width: number; height: number; rows: string[] } | null {
  const decoder = new SixelDecoder()
  for (const piece of pieces) expect(decoder.read(piece, 0, piece.length)).toBe(piece.length)
  const picture = decoder.finish()
  if (picture === null) return null
  const { width, height } = picture
  const drawn = picture.pixels()
  const pixelAt = (x: number, y: number): ArrayLike<number> =>
    x < drawn.width && y < drawn.height ? drawn.pixels.subarray((y * drawn.width + x) * 4, (y * drawn.width + x) * 4 + 4) : [0, 0, 0, 0]
  const rows = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
    const [r = 0, g = 0, b = 0, a = 0] = Array.from(pixelAt(x, y))
    if (a === 0) return '.'
    return r > 200 && g < 50 && b < 50 ? 'R' : r < 50 && g > 200 && b < 50 ? 'G' : r < 50 && g < 50 && b > 200 ? 'B' : 'x'
  }).join(''))
  return { width, height, rows }
}

const RED = '#1;2;100;0;0'
const GREEN = '#2;2;0;100;0'

describe('SixelDecoder (IMG-01)', () => {
  it('draws columns of six pixels, the lowest bit on top', () => {
    expect(decode(`${RED}@A~`)).toEqual({ width: 3, height: 6, rows: ['R.R', '.RR', '..R', '..R', '..R', '..R'] })
  })

  it('goes back with $, down with - and repeats with !', () => {
    expect(decode(`${RED}!4@$${GREEN}?!2A-#1@`)).toEqual({
      width: 4, height: 7, rows: ['RRRR', '.GG.', '....', '....', '....', '....', 'R...'],
    })
  })

  it('takes the size from the raster attributes when they are larger than what is drawn', () => {
    expect(decode(`"1;1;5;3${RED}@`)).toEqual({ width: 5, height: 3, rows: ['R....', '.....', '.....'] })
    expect(decode(`"1;1;1;1${RED}!3B`)).toMatchObject({ width: 3, height: 2 })
  })

  it('switches between registers and keeps what they hold', () => {
    expect(decode(`${RED}${GREEN}#1@#2@#1@`)?.rows).toEqual(['RGR'])
  })

  it('knows colours by hue, lightness and saturation', () => {
    expect(decode('#5;1;120;50;100@#6;1;240;50;100@#7;1;0;50;100@')?.rows).toEqual(['RGB'])
    expect(fromHls(0, 40, 0)).toBe(0xff666666)
    expect(fromHls(180, 100, 100)).toBe(0xffffffff)
  })

  it('has the colours of a VT340 before any are defined', () => {
    const decoder = new SixelDecoder()
    decoder.read('#2@#15@', 0, 7)
    expect([...decoder.finish()?.pixels().pixels ?? []]).toEqual([204, 33, 33, 255, 204, 204, 204, 255])
  })

  it('does not care where the pieces are cut', () => {
    const data = `"1;1;12;9${RED}!12~-$${GREEN}!3?!7F!2@$#1@`
    const whole = decode(data)
    for (let cut = 0; cut <= data.length; cut += 1) expect(decode(data.slice(0, cut), data.slice(cut))).toEqual(whole)
  })

  it('grows with wide pictures without losing what is drawn', () => {
    const picture = decode(`${RED}!600@!600@!600@-!1800@`)
    expect(picture).toMatchObject({ width: 1800, height: 7 })
    expect(picture?.rows[0]).toBe('R'.repeat(1800))
    expect(picture?.rows[6]).toBe('R'.repeat(1800))
  })

  it('stops at what is not sixel data', () => {
    expect(new SixelDecoder().read('~~ hello', 0, 8)).toBe(2)
    expect(new SixelDecoder().read('~\r\n', 0, 3)).toBe(1)
    expect(new SixelDecoder().read('~\x1b\\', 0, 3)).toBe(1)
  })

  it('has no picture to show when nothing was drawn', () => {
    expect(decode('')).toBeNull()
    expect(decode('#1;2;100;0;0')).toBeNull()
    expect(decode('$-$-')).toBeNull()
  })

  it('IMG-05: refuses what is larger than the largest picture', () => {
    expect(decode('!4096@')).toMatchObject({ width: 4096, height: 1 })
    expect(decode('!4096@@')).toBeNull()
    expect(decode('"1;1;5000;10@')).toBeNull()
    expect(decode(`${'-'.repeat(682)}C`)).toMatchObject({ width: 1, height: 4095 })
    expect(decode(`${'-'.repeat(683)}@`)).toBeNull()
  })

  it('reads parameters that were left out as 0', () => {
    expect(decode('#;2;100@')?.rows).toEqual(['R'])
    expect(decode('#1;2;;100;@')?.rows).toEqual(['G'])
    expect(decode(`";;4;2${RED}@`)).toEqual({ width: 4, height: 2, rows: ['R...', '....'] })
    expect(decode(`${RED}!@!;9@`)?.rows).toEqual(['RR'])
  })

  it('IMG-05: ignores parameters nobody needs, however many there are', () => {
    expect(decode(`"1;1;5;3;9;9;9${RED};7;7;7;7@`)).toEqual({ width: 5, height: 3, rows: ['R....', '.....', '.....'] })
    const decoder = new SixelDecoder()
    const separators = ';'.repeat(1_000_000)
    const before = process.memoryUsage().heapUsed
    for (let sent = 0; sent < 20; sent += 1) decoder.read(separators, 0, separators.length)
    expect(process.memoryUsage().heapUsed - before).toBeLessThan(20e6)
  })

  it('IMG-05: takes memory for what is drawn, not for the size a program claims', () => {
    const decoder = new SixelDecoder()
    const data = `"1;1;4096;4096${RED}@$@-@`
    decoder.read(data, 0, data.length)
    const picture = decoder.finish()
    expect(picture).toMatchObject({ width: 4096, height: 4096, drawn: { width: 1, height: 7 } })
    expect(picture?.bytes).toBeLessThan(5_000)
    expect(picture?.pixels().pixels).toHaveLength(7 * 4)
  })

  it('IMG-05: says how much memory it holds', () => {
    const decoder = new SixelDecoder()
    const band = `${RED}!4000~-`
    for (let index = 0; index < 100; index += 1) decoder.read(band, 0, band.length)
    expect(decoder.finish()?.bytes).toBeGreaterThanOrEqual(4_000 * 600 * 4)
    expect(decoder.finish()?.bytes).toBeLessThan(4_096 * 612 * 4)
  })

  it('NFR-09: a few bytes cannot keep it busy', () => {
    const started = performance.now()
    expect(decode('!999999999~')).toBeNull()
    expect(decode('!4096~$'.repeat(200_000))).toBeNull()
    expect(decode('-'.repeat(1_000_000))).toBeNull()
    expect(performance.now() - started).toBeLessThan(2_000)
  })
})

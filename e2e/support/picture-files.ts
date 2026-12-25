import type { Page } from '@playwright/test'
import { crc32, deflateSync } from 'node:zlib'
import type { Rgb } from './pixels'

/** A picture as a function of the pixel. */
export interface Drawing {
  readonly width: number
  readonly height: number
  readonly colorAt: (x: number, y: number) => Rgb
}

export const RED: Rgb = { r: 255, g: 0, b: 0 }
export const GREEN: Rgb = { r: 0, g: 255, b: 0 }
export const BLUE: Rgb = { r: 0, g: 0, b: 255 }
export const WHITE: Rgb = { r: 255, g: 255, b: 255 }
export const BLACK: Rgb = { r: 0, g: 0, b: 0 }

/** Red, green, blue and white from the upper left to the lower right: shows a picture that is mirrored, turned or has its channels mixed up. */
export const quarters = (width: number, height: number): Drawing => ({
  width, height,
  colorAt: (x, y) => (y < height / 2 ? (x < width / 2 ? RED : GREEN) : x < width / 2 ? BLUE : WHITE),
})

export const plain = (width: number, height: number, color: Rgb): Drawing => ({ width, height, colorAt: () => color })

/** The bytes of all pixels, row by row. */
export function toRaw({ width, height, colorAt }: Drawing, channels: 3 | 4): Buffer {
  const bytes = Buffer.alloc(width * height * channels, 255)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const { r, g, b } = colorAt(x, y)
      bytes.set([r, g, b], (y * width + x) * channels)
    }
  }
  return bytes
}

function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)]
  length.writeUInt32BE(data.length)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, check])
}

function pngFile(width: number, height: number, bitDepth: number, colorType: number, rows: Buffer): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([bitDepth, colorType], 8)
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(rows)), pngChunk('IEND', Buffer.alloc(0)),
  ])
}

export function toPng(drawing: Drawing): Buffer {
  const { width, height } = drawing
  const pixels = toRaw(drawing, 3)
  // Every row begins with the number of its filter: none.
  const rows = Array.from({ length: height }, (_, y) => [Buffer.from([0]), pixels.subarray(y * width * 3, (y + 1) * width * 3)]).flat()
  return pngFile(width, height, 8, 2, Buffer.concat(rows))
}

/** White, with one bit for each pixel: a tiny file of whatever size. */
export function toHugePng(side: number): Buffer {
  const row = Buffer.alloc(1 + Math.ceil(side / 8), 255)
  row[0] = 0
  return pngFile(side, side, 1, 0, Buffer.concat(Array.from({ length: side }, () => row)))
}

/** The colours of a drawing, and the number of each pixel's colour. */
function indexed({ width, height, colorAt }: Drawing): { palette: Rgb[]; pixels: number[] } {
  const palette: Rgb[] = []
  const pixels = Array.from({ length: width * height }, (_, index) => {
    const { r, g, b } = colorAt(index % width, Math.floor(index / width))
    const known = palette.findIndex((color) => color.r === r && color.g === g && color.b === b)
    return known < 0 ? palette.push({ r, g, b }) - 1 : known
  })
  return { palette, pixels }
}

/** Up to 128 colours. Its LZW never lets the codes grow, which every decoder accepts. */
export function toGif(drawing: Drawing): Buffer {
  const { width, height } = drawing
  const { palette, pixels } = indexed(drawing)
  const [clear, end, bits] = [128, 129, 8]
  const codes = [...pixels.flatMap((pixel, index) => (index % 100 === 0 ? [clear, pixel] : [pixel])), end]
  const data: number[] = []
  let [held, count] = [0, 0]
  for (const code of codes) {
    held |= code << count
    count += bits
    while (count >= 8) {
      data.push(held & 0xff)
      held >>= 8
      count -= 8
    }
  }
  const blocks = Array.from({ length: Math.ceil(data.length / 255) }, (_, index) => data.slice(index * 255, (index + 1) * 255))
  const size = [width & 0xff, width >> 8, height & 0xff, height >> 8]
  const colors = Array.from({ length: 128 }, (_, index) => palette[index] ?? BLACK).flatMap(({ r, g, b }) => [r, g, b])
  return Buffer.from([
    ...Buffer.from('GIF89a', 'latin1'), ...size, 0xf6, 0, 0, ...colors,
    0x2c, 0, 0, 0, 0, ...size, 0, 7, ...blocks.flatMap((block) => [block.length, ...block]), 0, 0x3b,
  ])
}

/** Made by the browser, which has an encoder. */
export async function toJpeg(page: Page, drawing: Drawing): Promise<Buffer> {
  const { width, height } = drawing
  const base64 = await page.evaluate(async ({ width, height, pixels }) => {
    const canvas = new OffscreenCanvas(width, height)
    const bytes = Uint8ClampedArray.from(atob(pixels), (char) => char.charCodeAt(0))
    canvas.getContext('2d')?.putImageData(new ImageData(bytes, width, height), 0, 0)
    const file = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })
    return btoa(String.fromCharCode(...new Uint8Array(await file.arrayBuffer())))
  }, { width, height, pixels: toRaw(drawing, 4).toString('base64') })
  return Buffer.from(base64, 'base64')
}

// What programs send to show them

const ESC = '\x1b'
const BEL = '\x07'
const ST = `${ESC}\\`

const chunksOf = (text: string, size: number): string[] =>
  Array.from({ length: Math.ceil(text.length / size) }, (_, index) => text.slice(index * size, (index + 1) * size))

/** iTerm2, whole. `options` such as `;width=10;height=3`. */
export const iterm = (file: Buffer, options = ''): string => `${ESC}]1337;File=inline=1;size=${file.length}${options}:${file.toString('base64')}${BEL}`

/** iTerm2, in parts, as tmux and slow lines need it. */
export const itermParts = (file: Buffer): string => [
  `${ESC}]1337;MultipartFile=inline=1;size=${file.length}${BEL}`,
  ...chunksOf(file.toString('base64'), 200).map((part) => `${ESC}]1337;FilePart=${part}${BEL}`),
  `${ESC}]1337;FileEnd${BEL}`,
].join('')

/** kitty, with the data in the stream, in chunks. `control` such as `a=T,f=100`. */
export const kitty = (data: Buffer, control: string): string => {
  const chunks = chunksOf(data.toString('base64'), 4096)
  return chunks.map((chunk, index) => `${ESC}_G${index === 0 ? `${control},` : ''}m=${index < chunks.length - 1 ? 1 : 0};${chunk}${ST}`).join('')
}

/** kitty, a command without data. */
export const kittyCommand = (control: string): string => `${ESC}_G${control}${ST}`

const percent = (channel: number): number => Math.round((channel * 100) / 255)

export function sixel(drawing: Drawing): string {
  const { width, height } = drawing
  const { palette, pixels } = indexed(drawing)
  const registers = palette.map(({ r, g, b }, index) => `#${index};2;${percent(r)};${percent(g)};${percent(b)}`)
  const bands = Array.from({ length: Math.ceil(height / 6) }, (_, band) =>
    palette.map((_color, color) => {
      const columns = Array.from({ length: width }, (_column, x) => {
        const bits = Array.from({ length: 6 }, (_row, row) => (pixels[(band * 6 + row) * width + x] === color ? 1 << row : 0))
        return String.fromCharCode(63 + bits.reduce((sum, bit) => sum + bit, 0))
      })
      // Runs of the same column are shortened, as every encoder does.
      return `#${color}${columns.join('').replace(/(.)\1{3,}/g, (run, char: string) => `!${run.length}${char}`)}`
    }).join('$'))
  return `${ESC}P0;1q"1;1;${width};${height}${registers.join('')}${bands.join('-')}${ST}`
}

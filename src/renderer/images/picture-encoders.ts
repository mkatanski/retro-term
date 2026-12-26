/** What programs send to show a picture, for the lab: the decoders are checked against pictures one can see. */
export const PICTURE_PROTOCOLS = ['iterm', 'kitty', 'sixel'] as const
export type PictureProtocol = (typeof PICTURE_PROTOCOLS)[number]

const KITTY_CHUNK = 4096
/** Steps per channel of the colours a sixel picture is made from. */
const SIXEL_STEPS = 6

function toBase64(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(text)
}

async function encodeIterm(canvas: OffscreenCanvas, cells: number): Promise<string> {
  const file = await canvas.convertToBlob({ type: 'image/png' })
  const size = cells > 0 ? `;width=${cells}` : ''
  return `\x1b]1337;File=inline=1${size}:${toBase64(new Uint8Array(await file.arrayBuffer()))}\x07`
}

/** `control`: what the command does, and with which picture. */
export function encodeKitty({ width, height, data }: ImageData, control: string): string {
  const text = toBase64(new Uint8Array(data.buffer))
  let output = ''
  for (let at = 0; at < text.length; at += KITTY_CHUNK) {
    const first = at === 0 ? `${control},f=32,s=${width},v=${height},` : ''
    output += `\x1b_G${first}m=${at + KITTY_CHUNK < text.length ? 1 : 0};${text.slice(at, at + KITTY_CHUNK)}\x1b\\`
  }
  return output
}

function encodeSixel({ width, height, data }: ImageData): string {
  const step = 255 / (SIXEL_STEPS - 1)
  // Dots of two colours for the shades between them.
  const pattern = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((rank) => (rank + 0.5) / 16)
  const registers = Array.from({ length: SIXEL_STEPS ** 3 }, (_, color) => {
    const channels = [Math.floor(color / SIXEL_STEPS ** 2), Math.floor(color / SIXEL_STEPS) % SIXEL_STEPS, color % SIXEL_STEPS]
    return `#${color};2;${channels.map((channel) => (channel * 100) / (SIXEL_STEPS - 1)).join(';')}`
  })
  const colorAt = (x: number, y: number): number => {
    const at = (y * width + x) * 4
    const threshold = pattern[(y % 4) * 4 + (x % 4)] ?? 0
    return [0, 1, 2].reduce((color, channel) => color * SIXEL_STEPS + Math.min(SIXEL_STEPS - 1, Math.floor((data[at + channel] ?? 0) / step + threshold)), 0)
  }
  const bands: string[] = []
  for (let top = 0; top < height; top += 6) {
    const rows = new Map<number, Uint8Array>()
    for (let y = top; y < Math.min(top + 6, height); y += 1) {
      for (let x = 0; x < width; x += 1) {
        const color = colorAt(x, y)
        const row = rows.get(color) ?? new Uint8Array(width)
        row[x] = (row[x] ?? 0) | (1 << (y - top))
        rows.set(color, row)
      }
    }
    bands.push([...rows].map(([color, row]) => `#${color}${String.fromCharCode(...row.map((bits) => bits + 63))}`).join('$'))
  }
  return `\x1bP0;1q"1;1;${width};${height}${registers.join('')}${bands.join('-')}\x1b\\`
}

/** `cells` is the width, 0 for the size of the picture; sixel has no such option. */
export async function encodePicture(protocol: PictureProtocol, canvas: OffscreenCanvas, cells: number): Promise<string> {
  if (protocol === 'iterm') return encodeIterm(canvas, cells)
  const image = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height)
  if (image === undefined) throw new Error('No canvas to read')
  return protocol === 'kitty' ? encodeKitty(image, `a=T,q=2${cells > 0 ? `,c=${cells}` : ''}`) : encodeSixel(image)
}

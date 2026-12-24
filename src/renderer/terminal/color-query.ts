import type { PhosphorId } from '@shared/settings'
import { PHOSPHORS, type LinearRgb } from '../gpu/phosphor'

const TEXT_COLOR = 10
const BACKGROUND_COLOR = 11

const linearToSrgb = (channel: number): number => (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055)

/** XParseColor notation with 16 bits per channel, as xterm answers. */
function colorSpec(color: LinearRgb): string {
  return `rgb:${color.map((channel) => Math.round(linearToSrgb(channel) * 255).toString(16).padStart(2, '0').repeat(2)).join('/')}`
}

/**
 * The reply to OSC 10 or 11, or '' when nothing was asked. Each further `;`-separated value belongs to the next
 * number, so `10;?;?` asks for both. The answer ends like the question. Requests to change a colour are ignored: the phosphor decides (NFR-09).
 */
export function answerColorQuery(number: number, data: string, phosphor: PhosphorId, terminator: string): string {
  const { text, rasterCentre } = PHOSPHORS[phosphor]
  return data.split(';').map((value, offset) => {
    const asked = number + offset
    if (value !== '?' || asked > BACKGROUND_COLOR) return ''
    return `\x1b]${asked};${colorSpec(asked === TEXT_COLOR ? text : rasterCentre)}${terminator}`
  }).join('')
}

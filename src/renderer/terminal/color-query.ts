import type { PhosphorId } from '@shared/settings'
import { PHOSPHORS, type LinearRgb } from '../gpu/phosphor'

const TEXT_COLOR = 10
const BACKGROUND_COLOR = 11

const linearToSrgb = (channel: number): number => (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055)

/** 0xRRGGBB of a light. */
export const hexOf = (light: LinearRgb): number => light.reduce((hex, channel) => (hex << 8) | Math.round(linearToSrgb(channel) * 255), 0)

/** XParseColor notation of 0xRRGGBB with 16 bits per channel, as xterm answers. */
export const colorSpec = (hex: number): string =>
  `rgb:${[hex >> 16, hex >> 8, hex].map((channel) => (channel & 0xff).toString(16).padStart(2, '0').repeat(2)).join('/')}`

/**
 * The reply to OSC 10 or 11, or '' when nothing was asked. Each further `;`-separated value belongs to the next
 * number, so `10;?;?` asks for both. The answer ends like the question. Requests to change a colour are ignored: the phosphor decides (NFR-09).
 */
export function answerColorQuery(number: number, data: string, phosphor: PhosphorId, terminator: string): string {
  const { text, rasterCentre } = PHOSPHORS[phosphor]
  return data.split(';', BACKGROUND_COLOR - TEXT_COLOR + 1).map((value, offset) => {
    const asked = number + offset
    if (value !== '?' || asked > BACKGROUND_COLOR) return ''
    return `\x1b]${asked};${colorSpec(hexOf(asked === TEXT_COLOR ? text : rasterCentre))}${terminator}`
  }).join('')
}

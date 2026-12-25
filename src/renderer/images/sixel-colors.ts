import { paletteColor } from '../terminal/palette'

/** More than any encoder uses; numbers beyond it wrap around. */
export const COLOR_REGISTERS = 4_096

/** A pixel as the bytes R, G, B, A in memory. */
export const opaque = (red: number, green: number, blue: number): number => (0xff000000 | (blue << 16) | (green << 8) | red) >>> 0

const share = (percent: number): number => Math.min(100, percent) / 100
const level = (value: number): number => Math.round(value * 255)

export const fromPercent = (red: number, green: number, blue: number): number =>
  opaque(level(share(red)), level(share(green)), level(share(blue)))

/** The VT340 starts its hue circle at blue: 120 is red and 240 is green. */
export function fromHls(hue: number, lightness: number, saturation: number): number {
  const light = share(lightness)
  const reach = share(saturation) * Math.min(light, 1 - light)
  const channel = (offset: number): number => {
    const position = (offset + (hue + 240) / 30) % 12
    return level(light - reach * Math.max(-1, Math.min(position - 3, 9 - position, 1)))
  }
  return opaque(channel(0), channel(8), channel(4))
}

/** The colours a VT340 has after it was switched on, in percent. */
const VT340 = [
  [0, 0, 0], [20, 20, 80], [80, 13, 13], [20, 80, 20], [80, 20, 80], [20, 80, 80], [80, 80, 20], [53, 53, 53],
  [26, 26, 26], [33, 33, 60], [60, 26, 26], [33, 60, 33], [60, 33, 60], [33, 60, 60], [60, 60, 33], [80, 80, 80],
] as const

/** Fresh registers for one picture: what another one defined never leaks into it. */
export function createRegisters(): Uint32Array {
  return Uint32Array.from({ length: COLOR_REGISTERS }, (_, index) => {
    const [red, green, blue] = VT340[index] ?? [0, 0, 0]
    if (index < VT340.length) return fromPercent(red, green, blue)
    const color = index < 256 ? paletteColor(index) : 0
    return opaque(color >> 16, (color >> 8) & 255, color & 255)
  })
}

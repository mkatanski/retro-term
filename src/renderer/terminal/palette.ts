import { ANSI_PALETTE } from '../contracts/ansi-palette'

const CUBE_LEVELS = [0x00, 0x5f, 0x87, 0xaf, 0xd7, 0xff] as const

const grey = (level: number): number => (level << 16) | (level << 8) | level

function xtermColor(index: number): number {
  if (index >= 232) return grey(8 + (index - 232) * 10)
  const cube = index - 16
  const level = (step: number): number => CUBE_LEVELS[step % 6] ?? 0
  return (level(Math.floor(cube / 36)) << 16) | (level(Math.floor(cube / 6)) << 8) | level(cube)
}

/** 0xRRGGBB of 256 colours. */
export type Palette = Readonly<Uint32Array>

/** Those of xterm, but for the first 16, which are ours. Every channel begins with this one. */
export const DEFAULT_PALETTE: Palette = Uint32Array.from({ length: 256 }, (_, index) => ANSI_PALETTE[index] ?? xtermColor(index))

/** 0xRRGGBB of one of the 256 colours. */
export const paletteColor = (index: number, palette = DEFAULT_PALETTE): number => palette[index] ?? 0

export type KeptContrast = 'visible' | 'readable'

/**
 * The contrast that text in a colour keeps (COLOR-04), where its value alone does not tell: it is an ANSI colour that a
 * program has changed. ANSI 0 and 8 may be fainter than the others.
 */
export function keptContrast(index: number, palette: Palette): KeptContrast | null {
  if (index >= ANSI_PALETTE.length || palette[index] === DEFAULT_PALETTE[index]) return null
  return index % 8 === 0 ? 'visible' : 'readable'
}

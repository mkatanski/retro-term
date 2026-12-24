import { ANSI_PALETTE } from '../contracts/ansi-palette'

const CUBE_LEVELS = [0x00, 0x5f, 0x87, 0xaf, 0xd7, 0xff] as const

const grey = (level: number): number => (level << 16) | (level << 8) | level

function xtermColor(index: number): number {
  if (index >= 232) return grey(8 + (index - 232) * 10)
  const cube = index - 16
  const level = (step: number): number => CUBE_LEVELS[step % 6] ?? 0
  return (level(Math.floor(cube / 36)) << 16) | (level(Math.floor(cube / 6)) << 8) | level(cube)
}

const PALETTE = Uint32Array.from({ length: 256 }, (_, index) => ANSI_PALETTE[index] ?? xtermColor(index))

/** 0xRRGGBB of one of xterm's 256 colours. */
export const paletteColor = (index: number): number => PALETTE[index] ?? 0

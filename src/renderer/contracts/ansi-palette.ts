/**
 * The 16 ANSI colours, 0xRRGGBB: written into the CellGrid by the terminal and recognised there by the text pass.
 * None is a round value, so in COLOR an ANSI colour can be told from a truecolor request and only the former is
 * adjusted for contrast (COLOR-05).
 */
export const ANSI_PALETTE: readonly number[] = [
  0x14120f, 0xdd5b49, 0x87c655, 0xe6b84e, 0x4f8bca, 0xcf86c8, 0x49aea8, 0xe1dbcd,
  0x7a7568, 0xff8670, 0xb0e87a, 0xffd976, 0x8cc3f6, 0xeeabe6, 0x7adcd2, 0xfff8eb,
]

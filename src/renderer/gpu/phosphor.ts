import type { PhosphorId } from '@shared/settings'

/** Linear-light RGB. */
export type LinearRgb = readonly [number, number, number]

export interface Phosphor {
  readonly id: PhosphorId
  readonly label: string
  /** False only for the full-colour tube. */
  readonly monochrome: boolean
  /** Hue of default text. */
  readonly text: LinearRgb
  /** Hue the text drifts to when driven hard (bold, fresh characters, blooms). */
  readonly hot: LinearRgb
  /** Hue of dim text. */
  readonly dim: LinearRgb
  /** Glow of the bare raster in the middle of the tube and at its rim. */
  readonly rasterCentre: LinearRgb
  readonly rasterEdge: LinearRgb
  /** Afterglow time constant per channel, seconds. */
  readonly decay: LinearRgb
}

export function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

export function hexToLinear(hex: number): LinearRgb {
  return [
    srgbToLinear(((hex >> 16) & 0xff) / 255),
    srgbToLinear(((hex >> 8) & 0xff) / 255),
    srgbToLinear((hex & 0xff) / 255),
  ]
}

/** Starting values from docs/PRD.md section 4.4; amber is sampled from docs/reference/target-look.png. */
export const PHOSPHORS: Readonly<Record<PhosphorId, Phosphor>> = {
  amber: {
    id: 'amber',
    label: 'AMBER',
    monochrome: true,
    text: hexToLinear(0xf5c266),
    hot: hexToLinear(0xffe0a8),
    dim: hexToLinear(0xc4701c),
    rasterCentre: hexToLinear(0x5f2f0a),
    rasterEdge: hexToLinear(0x210f02),
    decay: [0.09, 0.07, 0.05],
  },
  green: {
    id: 'green',
    label: 'GREEN',
    monochrome: true,
    text: hexToLinear(0x8df7a0),
    hot: hexToLinear(0xd6ffdd),
    dim: hexToLinear(0x1f9a4c),
    rasterCentre: hexToLinear(0x0b3a17),
    rasterEdge: hexToLinear(0x031408),
    decay: [0.05, 0.12, 0.06],
  },
  ice: {
    id: 'ice',
    label: 'ICE',
    monochrome: true,
    text: hexToLinear(0xcde8fa),
    hot: hexToLinear(0xf6fcff),
    dim: hexToLinear(0x5e93b0),
    rasterCentre: hexToLinear(0x12303f),
    rasterEdge: hexToLinear(0x060f16),
    decay: [0.04, 0.05, 0.08],
  },
  // The two-layer tube of old radar screens: struck, it flashes blue-white; what stays is a long yellow-green glow.
  // `decay` is that of the slow layer, crt/two-layers.ts has the rest.
  p7: {
    id: 'p7',
    label: 'P7',
    monochrome: true,
    text: hexToLinear(0xc6f0d8),
    hot: hexToLinear(0xeaf8f1),
    dim: hexToLinear(0x5c9e74),
    rasterCentre: hexToLinear(0x1c2a12),
    rasterEdge: hexToLinear(0x0a1006),
    decay: [0.5, 0.48, 0.03],
  },
  color: {
    id: 'color',
    label: 'COLOR',
    monochrome: false,
    text: hexToLinear(0xe8dfcc),
    hot: hexToLinear(0xfffaf0),
    dim: hexToLinear(0x9a9484),
    rasterCentre: hexToLinear(0x1c1a16),
    rasterEdge: hexToLinear(0x0a0a0a),
    decay: [0.04, 0.04, 0.04],
  },
}

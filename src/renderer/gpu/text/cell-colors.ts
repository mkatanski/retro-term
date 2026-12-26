import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { hexToLinear, type LinearRgb, type Phosphor } from '../phosphor'
import { luminance, scaleLight, toOklch, withLuminance } from './color-space'
import { phosphorLight, sourceTint, type Tint } from './phosphor-light'

export interface CellStyle {
  /** 0xRRGGBB, or null for the phosphor's own text colour. */
  readonly fg: number | null
  /** 0xRRGGBB, or null for a cell that lights nothing behind its text. */
  readonly bg: number | null
  readonly bold: boolean
  readonly dim: boolean
  /** Inverse or selected (but not both). */
  readonly swapped: boolean
  /** Contrast on the raster below which text must not fall, where `fg` is an ANSI colour that a program has changed. */
  readonly floor?: 'visible' | 'readable' | null
  /** The glyph is an area (block, Powerline) that has to match a neighbouring field, not text to be read. */
  readonly solid: boolean
}

/** Light emitted by a cell. */
export interface CellColors {
  readonly glyph: LinearRgb
  readonly field: LinearRgb | null
}

export const MIN_TEXT_CONTRAST = 3

/** Target slightly above the promised minimum, so rounding on the GPU cannot fall below it. */
const CONTRAST_TARGET = 3.02
const READABLE_TARGET = 4.6
/** The same for an ANSI colour that a program has made darker than ours are, with room for what has burnt in (TUBE-01). */
const KEPT_TARGET = 4.9
/** Contrast of text against background is offset by this much in the WCAG formula. */
const AMBIENT = 0.05
const BOLD_GAIN = 1.3
const DIM_GAIN = 0.45
/** Lightness from which on text of a colour is fully readable, not just visible. */
const READABLE_FROM = 0.6
/** Saturated colours look brighter than grey of the same lightness. */
const CHROMA_WEIGHT = 0.3
/** Lightness below which a background is as dark as the bare raster. */
const FIELD_TOE = 0.1
const FIELD_GAMMA = 1.2
const UNLIT: LinearRgb = [0, 0, 0]

const PALETTE_COLORS: ReadonlySet<number> = new Set(ANSI_PALETTE)

const lerp = (from: number, to: number, amount: number): number => from + (to - from) * amount
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

/**
 * How hard a background of this colour drives the phosphor, 0..1. S-shaped: dark themes stay close to the
 * raster and real colours become clearly bright, because no text reads well on a field half way between.
 */
function fieldDrive(color: number): number {
  const x = clamp01((toOklch(hexToLinear(color)).lightness - FIELD_TOE) / (1 - FIELD_TOE))
  return (x * x * (3 - 2 * x)) ** FIELD_GAMMA
}

interface Limits {
  /** Luminance of the bare raster plus the ambient term. */
  readonly base: number
  /** Least luminance of text on the bare raster. */
  readonly visible: number
  readonly readable: number
  /** Least luminance of text in an ANSI colour that a program has changed. */
  readonly kept: number
  /** Brightest light this tube gives. */
  readonly brightest: number
}

function limitsOf(phosphor: Phosphor): Limits {
  const base = luminance(phosphor.rasterCentre) + AMBIENT
  return {
    base,
    visible: CONTRAST_TARGET * base - AMBIENT,
    readable: READABLE_TARGET * base - AMBIENT,
    kept: KEPT_TARGET * base - AMBIENT,
    brightest: phosphor.monochrome ? luminance(phosphor.hot) : 1,
  }
}

/**
 * Luminance closest to `wanted` that can be read on a field. Keeps text darker or lighter than the field as
 * requested when that side has room, and changes sides when it has not. Plain default text (`free`) asked for
 * no light in particular, so where it has to move it goes all the way.
 */
function readableOn(field: number, wanted: number, darker: boolean, free: boolean, { base, brightest }: Limits): number {
  const lightest = CONTRAST_TARGET * (field + base) - base
  const darkest = (field + base) / CONTRAST_TARGET - base
  const goDarker = darker ? darkest >= 0 : lightest > brightest
  if (!goDarker) return wanted >= lightest ? wanted : free ? brightest : lightest
  if (darker && wanted <= darkest) return wanted
  return free ? 0 : darkest
}

/** In a one-phosphor tube a colour can only choose how hard the phosphor is driven, and tint it a little. */
function monochromeColors({ fg, bg, bold, dim, solid, floor = null }: CellStyle, phosphor: Phosphor): CellColors {
  const limits = limitsOf(phosphor)
  const textLuminance = luminance(phosphor.text)
  const light = (level: number, tint?: Tint): LinearRgb => phosphorLight(phosphor, level, tint)
  const fieldLevel = (color: number): number => textLuminance * fieldDrive(color)

  const field = bg === null ? null : light(fieldLevel(bg), sourceTint(bg))
  if (fg !== null && fg === bg) return { glyph: field ?? UNLIT, field }
  if (solid) {
    const area = fg === null ? phosphor.text : light(fieldLevel(fg), sourceTint(fg))
    return { glyph: dim ? scaleLight(area, DIM_GAIN) : area, field }
  }

  const tint = fg === null ? undefined : sourceTint(fg)
  let level = textLuminance
  if (fg !== null) {
    const { lightness, chroma } = toOklch(hexToLinear(fg))
    const strength = clamp01(lightness + CHROMA_WEIGHT * chroma)
    const [visible, readable, brightest] = [limits.visible, limits.readable, limits.brightest].map(Math.cbrt) as [number, number, number]
    const drive = strength < READABLE_FROM
      ? lerp(visible, readable, strength / READABLE_FROM)
      : lerp(readable, brightest, (strength - READABLE_FROM) / (1 - READABLE_FROM))
    level = floor === 'readable' && bg === null ? Math.max(drive ** 3, limits.kept) : drive ** 3
  }
  if (bold) level = Math.min(limits.brightest, level * BOLD_GAIN)
  if (dim) level = Math.max(limits.visible, level * DIM_GAIN)

  if (field !== null && bg !== null) {
    const fieldLuminance = luminance(field)
    const darker = fg !== null && fieldLevel(fg) < fieldLevel(bg)
    level = readableOn(fieldLuminance, darker && fg !== null ? fieldLevel(fg) : level, darker, fg === null && !dim, limits)
  }
  const untouched = fg === null && level === textLuminance
  return { glyph: untouched ? phosphor.text : light(level, tint), field }
}

/** The colour tube shows what was asked for; only default and ANSI text is moved to where it can be read. */
function fullColors({ fg, bg, bold, dim, solid, floor = null }: CellStyle, phosphor: Phosphor): CellColors {
  const limits = limitsOf(phosphor)
  const field = bg === null ? null : hexToLinear(bg)
  const requested = fg === null ? phosphor.text : hexToLinear(fg)
  const hidden = fg !== null && fg === bg
  const adjustable = !solid && !hidden && (fg === null || floor !== null || PALETTE_COLORS.has(fg))
  const original = luminance(requested)
  let level = adjustable && floor === 'readable' && field === null ? Math.max(original, limits.kept) : original
  if (bold && adjustable) level = Math.min(limits.brightest, level * BOLD_GAIN)
  if (dim) level = Math.max(Math.min(original, limits.visible), level * DIM_GAIN)
  if (adjustable) {
    level = field === null
      ? Math.max(level, limits.visible)
      : readableOn(luminance(field), level, original < luminance(field), fg === null && !dim, limits)
  }
  return { glyph: level === original ? requested : withLuminance(requested, level), field }
}

export function resolveCellColors(style: CellStyle, phosphor: Phosphor): CellColors {
  const { glyph, field } = phosphor.monochrome ? monochromeColors(style, phosphor) : fullColors(style, phosphor)
  return style.swapped ? { glyph: field ?? UNLIT, field: glyph } : { glyph, field }
}

import { PHOSPHOR_IDS, type PhosphorId } from '@shared/settings'
import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { PHOSPHORS, type Phosphor } from '../phosphor'
import { resolveCellColors, type CellStyle } from '../text/cell-colors'
import { luminance } from '../text/color-space'

/** Time constants of the coating, seconds: a still picture has burnt in after three of the first, and faded after three of the second. */
export const RISE_SECONDS = 400
export const FADE_SECONDS = 200

/**
 * What is burnt in after `seconds` in front of a picture of brightness `light`, both 0..1 of default text light.
 * Exact, so any split of the time gives the same result. The WGSL twin is `burn` in burn-in.wgsl.
 */
export function burn(burnt: number, light: number, seconds: number): number {
  return light + (burnt - light) * Math.exp(-seconds / (light > burnt ? RISE_SECONDS : FADE_SECONDS))
}

/** Time in front of one picture; null is a picture that leaves nothing behind. */
export interface Exposure<Picture> {
  readonly picture: Picture | null
  readonly seconds: number
}

/** Not a whole second, or a cursor that blinks once a second would always be caught in the same phase. */
export const STEP_SECONDS = 1.1

/**
 * Keeps the time that pictures have stood on the tube and hands it out in steps large enough to be worth a GPU pass.
 * A picture must stay readable until the frame after it.
 */
export class ExposureMeter<Picture> {
  readonly #countsFrames: boolean
  #last: { readonly time: number; readonly picture: Picture | null; readonly burning: boolean } | null = null
  /** Seconds not yet handed out: in front of the last picture, and with nothing burning in. */
  #lit = 0
  #dark = 0

  /** With `countsFrames` off only age() makes time pass. */
  constructor(countsFrames: boolean) {
    this.#countsFrames = countsFrames
  }

  /** Call once per frame. `burning` is false while burn-in is turned off. */
  frame(time: number, picture: Picture, burning: boolean): Exposure<Picture>[] {
    const steps = this.settle(time)
    if (burning && this.#dark >= STEP_SECONDS) {
      steps.push({ picture: null, seconds: this.#dark })
      this.#dark = 0
    }
    this.#last = { time, picture, burning }
    return steps
  }

  /** The time in front of the last picture until now. Call before forgetPicture(), or that time is lost. */
  settle(time: number): Exposure<Picture>[] {
    const last = this.#last
    if (last === null) return []
    if (this.#countsFrames) this.#pass(Math.max(0, time - last.time))
    this.#last = { ...last, time }
    if (last.picture === null || this.#lit < STEP_SECONDS) return []
    const seconds = this.#lit
    this.#lit = 0
    return [{ picture: last.picture, seconds }]
  }

  /** Lets time pass in front of the picture that is there now. */
  age(seconds: number): void {
    if (this.#last !== null) this.#pass(Math.max(0, seconds))
  }

  /** The last picture can no longer be read. */
  forgetPicture(): void {
    if (this.#last !== null) this.#last = { ...this.#last, picture: null }
    this.#lit = 0
  }

  /** Drops the time that has not been handed out. */
  reset(): void {
    this.#lit = 0
    this.#dark = 0
  }

  #pass(seconds: number): void {
    if (this.#last?.picture === null) return
    if (this.#last?.burning === true) this.#lit += seconds
    else this.#dark += seconds
  }
}

/** Brightest ghost there may be, as a share of default text light. */
export const MAX_GHOST = 0.06

const PLAIN: CellStyle = { fg: null, bg: null, bold: false, dim: false, swapped: false, solid: false }
const AMBIENT = 0.05
/** Keeps rounding on the GPU from eating into the contrast that COLOR-04 promises. */
const MARGIN = 0.98

/**
 * Luminance of the brightest ghost that leaves every ANSI colour on the raster the contrast COLOR-04 asks for. Text on
 * a field needs no limit: the composite shader hides the ghost in the light around it.
 */
function brightestGhost(phosphor: Phosphor): number {
  const raster = luminance(phosphor.rasterCentre)
  const limits = ANSI_PALETTE.flatMap((fg, index) =>
    [false, true].map((dim) => {
      const needed = dim || index % 8 === 0 ? 3 : 4.5
      const text = luminance(resolveCellColors({ ...PLAIN, fg, dim }, phosphor).glyph)
      return text / (needed - 1) - raster - AMBIENT
    }),
  )
  return Math.max(0, Math.min(MAX_GHOST * luminance(phosphor.text), MARGIN * Math.min(...limits)))
}

/** The ghost makes the bare raster glow brighter by this factor, so it is as faint at the rim as in the middle. */
const FULL_GAIN = new Map<PhosphorId, number>(
  PHOSPHOR_IDS.map((id) => [id, brightestGhost(PHOSPHORS[id]) / luminance(PHOSPHORS[id].rasterCentre)]),
)

/** Lifts the lower half of the BURN-IN setting, where a ghost in proportion to it would be too faint to be noticed. */
const GHOST_CURVE = 0.7

/** Extra light of the raster where something has burnt in fully, for the BURN-IN setting at an effect level of 0, 0.5 or 1. */
export function ghostGain(phosphor: PhosphorId, burnIn: number, effects: number): number {
  return (FULL_GAIN.get(phosphor) ?? 0) * burnIn ** GHOST_CURVE * effects
}

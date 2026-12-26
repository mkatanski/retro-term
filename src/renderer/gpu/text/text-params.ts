import type { Size } from '../../chassis/layout'
import { CellFlag, type CellGrid, type CursorState } from '../../contracts/cell-grid'
import type { Point } from '../crt-geometry'
import type { LinearRgb, Phosphor } from '../phosphor'
import { MIN_TEXT_CONTRAST, resolveCellColors } from './cell-colors'
import { cellStyle } from './cell-style'
import { contrastRatio, luminance } from './color-space'
import type { CellBox } from './grid-metrics'
import { linePlaces } from './line-places'
import { phosphorLight } from './phosphor-light'

/** Size of the `TextParams` struct in text.wgsl. */
export const PARAM_FLOATS = 52
/** A new character settles within this time; the shader has the same constant. */
export const FLASH_SECONDS = 0.15
const FLASH_GAIN = 0.8
/** 1 Hz: lit in the first half of the period. */
const BLINK_PERIOD = 1

export interface TextParamsInput {
  /** Device px. */
  readonly target: Size
  readonly origin: Point
  readonly box: CellBox
  readonly grid: CellGrid
  readonly cursor: CursorState
  readonly phosphor: Phosphor
  readonly time: number
  /** Time at which the ages in the cell buffer were measured, and the least of them. */
  readonly packedAt: number
  readonly youngest: number
  readonly blinking: boolean
  /** Strength of the flash of new characters, 0..1. */
  readonly flash: number
  readonly reducedMotion: boolean
}

interface CursorLook {
  /** Left, top, right, bottom in device px; empty when nothing is to be drawn. */
  readonly rect: readonly [number, number, number, number]
  /** Thickness of a hollow cursor, 0 when filled. */
  readonly frame: number
  readonly light: LinearRgb
  /** Glyph colour inside the cursor. */
  readonly glyph: LinearRgb
}

const UNLIT: LinearRgb = [0, 0, 0]
const NO_CURSOR: CursorLook = { rect: [0, 0, 0, 0], frame: 0, light: UNLIT, glyph: UNLIT }

const isLitPhase = (seconds: number): boolean => ((seconds % BLINK_PERIOD) + BLINK_PERIOD) % BLINK_PERIOD < BLINK_PERIOD / 2

function cursorLook({ cursor, grid, box, origin, phosphor, time, reducedMotion }: TextParamsInput): CursorLook {
  const { col, row, style, focused } = cursor
  const inside = col >= 0 && row >= 0 && col < grid.cols && row < grid.rows
  const blinks = cursor.blink && focused && !reducedMotion
  if (!cursor.visible || !inside || (blinks && !isLitPhase(time - cursor.movedAt))) return NO_CURSOR

  const index = row * grid.cols + col
  const flags = grid.flags[index] ?? 0
  const first = flags & CellFlag.WideTail && col > 0 ? col - 1 : col
  const cells = flags & (CellFlag.Wide | CellFlag.WideTail) ? 2 : 1
  const left = origin.x + first * box.width
  const top = origin.y + row * box.height
  const right = left + cells * box.width
  const bottom = top + box.height

  const base = luminance(phosphor.rasterCentre)
  const field = luminance(resolveCellColors(cellStyle(grid, index, false), phosphor).field ?? UNLIT)
  const standsOut = contrastRatio(luminance(phosphor.text) + base, field + base) >= MIN_TEXT_CONTRAST
  const [light, opposite] = standsOut ? [phosphor.text, UNLIT] : [UNLIT, phosphor.text]
  const thin = Math.max(1, Math.round(box.pixel / 2))

  if (!focused) return { rect: [left, top, right, bottom], frame: thin, light, glyph: light }
  if (style === 'bar') return { rect: [left, top, left + Math.max(1, Math.round(box.pixel * 0.75)), bottom], frame: 0, light, glyph: light }
  if (style === 'underline') return { rect: [left, bottom - box.pixel, right, bottom], frame: 0, light, glyph: light }
  return { rect: [left, top, right, bottom], frame: 0, light, glyph: opposite }
}

/** Writes the `TextParams` struct of text.wgsl. Equal input for the eye gives equal values, so still frames can be skipped. */
export function packTextParams(target: Float32Array, input: TextParamsInput): void {
  const { box, grid, phosphor, time, reducedMotion } = input
  const cursor = cursorLook(input)
  const flash = reducedMotion ? 0 : FLASH_GAIN * input.flash
  const passed = Math.max(0, time - input.packedAt)
  const settled = flash === 0 || input.youngest + passed >= FLASH_SECONDS
  const blinkOn = !input.blinking || reducedMotion || isLitPhase(time)
  const { underline, strike, overline, double, wave } = linePlaces(box)
  target.set([
    input.target.width, input.target.height, input.origin.x, input.origin.y,
    box.width, box.height, grid.cols, grid.rows,
    ...cursor.rect,
    ...cursor.light, 0,
    ...cursor.glyph, 0,
    ...phosphorLight(phosphor, luminance(phosphor.dim)), 0,
    ...phosphor.text, 0,
    ...phosphor.hot, 0,
    ...underline, ...strike,
    cursor.frame, settled ? FLASH_SECONDS : passed, flash, blinkOn ? 1 : 0,
    phosphor.monochrome ? 1 : 0, box.pixel, ...overline,
    ...double.upper, ...double.lower,
    wave.centre, wave.amplitude, wave.thickness, 0,
  ])
}

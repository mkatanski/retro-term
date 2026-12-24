import type { Settings } from '@shared/settings'
import type { ChassisLayout } from '../chassis/layout'
import type { CellGrid, CursorState } from './cell-grid'
import type { LedState, SignalState } from './signal'

/** How the physical controls look right now. */
export interface ControlVisuals {
  /** Button currently held down, 0..3, or -1. */
  readonly pressedButton: number
  /** Control under the pointer or keyboard focus, or null. */
  readonly highlighted: ControlId | null
}

export const CONTROL_IDS = [
  'knob-brightness',
  'knob-glow',
  'knob-interference',
  'button-color',
  'button-ice',
  'button-green',
  'button-amber',
  'speaker',
] as const
export type ControlId = (typeof CONTROL_IDS)[number]

/** Everything one frame depends on. */
export interface RenderInput {
  /** Seconds since the app started. */
  readonly time: number
  readonly grid: CellGrid
  readonly cursor: CursorState
  readonly settings: Settings
  readonly signal: SignalState
  readonly leds: LedState
  readonly controls: ControlVisuals
  /** `prefers-reduced-motion`: no pass may move, blink or flash anything of its own accord. */
  readonly reducedMotion: boolean
}

/** Where text lands, in CSS px relative to the screen rect's top-left corner. */
export interface GridMetrics {
  readonly cols: number
  readonly rows: number
  readonly cellWidth: number
  readonly cellHeight: number
  readonly originX: number
  readonly originY: number
}

/** Handed to every pass for one frame. */
export interface PassContext {
  readonly device: GPUDevice
  readonly encoder: GPUCommandEncoder
  /** Uniform buffer holding the `Frame` struct from gpu/frame.wgsl. */
  readonly frame: GPUBuffer
  readonly input: RenderInput
  /** Seconds since the previous frame, clamped to 0.1. */
  readonly dt: number
}

export interface Resizable {
  resize(layout: ChassisLayout, dpr: number): void
  dispose(): void
}

/**
 * Draws cells and cursor as emitted light: rgba16float, linear RGB, already in the phosphor's hue; default text has
 * exactly the preset's text colour. Its size is lightTextureSize(). Black where nothing glows.
 */
export interface TextPass extends Resizable {
  /** Recomputed by resize() and setFontSize(). */
  readonly metrics: GridMetrics
  setFontSize(fontSize: number): void
  encode(context: PassContext): GPUTextureView
}

/** Adds phosphor afterglow. Same size and format as the text texture. */
export interface PhosphorPass extends Resizable {
  encode(context: PassContext, text: GPUTextureView): GPUTextureView
}

/** Wide, soft halo of its input. Any size (sampled with normalised coordinates), rgba16float. */
export interface BloomPass extends Resizable {
  encode(context: PassContext, light: GPUTextureView): GPUTextureView
}

/**
 * The monitor's body, lit by the room, the LEDs and the screen's own light.
 * Window-sized in device px, rgba16float, linear, premultiplied alpha (0 outside the body, soft shadow included).
 * Inside the screen rect alpha is 0 and the colour is what the glass reflects: the composite pass adds it on top of
 * the picture and makes the result opaque.
 */
export interface ChassisPass extends Resizable {
  encode(context: PassContext, screenGlow: GPUTextureView): GPUTextureView
}

export interface CompositeInputs {
  readonly phosphor: GPUTextureView
  readonly bloom: GPUTextureView
  readonly chassis: GPUTextureView
}

/** Turns light into a CRT picture (curvature, raster, mask, noise, glass) and puts it into the chassis. */
export interface CompositePass extends Resizable {
  encode(context: PassContext, inputs: CompositeInputs, target: GPUTextureView): void
}

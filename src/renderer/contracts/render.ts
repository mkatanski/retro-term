import type { Settings } from '@shared/settings'
import type { ChassisLayout, ChassisPlan } from '../chassis/layout'
import type { ButtonFace } from './buttons'
import type { CellGrid, CursorState } from './cell-grid'
import type { Plate, ScreenImage, VectorScene } from './pictures'
import { ONE_CHANNEL, type ChannelState, type LedState, type SignalState } from './signal'

/** How the physical controls look right now. */
export interface ControlVisuals {
  /** Index of the programmable key that is held down, or -1. */
  readonly pressedKey: number
  /** The name plate is in: held down, or kept there while the settings it opens are on the screen. */
  readonly plateIn: boolean
  /** Control under the pointer or keyboard focus, or null. */
  readonly highlighted: ControlId | null
}

/** Nobody touches the controls. */
export const UNTOUCHED: ControlVisuals = { pressedKey: -1, plateIn: false, highlighted: null }

export const CONTROL_IDS = [
  'knob-brightness',
  'knob-glow',
  'knob-interference',
  'knob-phosphor',
  'knob-channel',
  /** The programmable ones. */
  'key-1',
  'key-2',
  'key-3',
  'key-4',
  'key-5',
  'speaker',
  /** The name plate opens the settings. */
  'plate',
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
  readonly channels: ChannelState
  readonly controls: ControlVisuals
  /** The programmable keys, left to right; one that is missing is blank. */
  readonly keys: readonly ButtonFace[]
  /** Drawn together with the text; null for none. */
  readonly vectors: VectorScene | null
  readonly images: readonly ScreenImage[]
  /** Something opaque stands here in front of the images, or a veil. The grid has nothing behind it either, or only faint text. */
  readonly plates: readonly Plate[]
  /** Where the window lies on its display, -1..1 each way: the reflection on the glass moves against it. */
  readonly place: { readonly x: number; readonly y: number }
  /** How far the drawer with the controls has come out, 0..1 (CTRL-11). Only a chassis without a housing has one. */
  readonly drawer: number
  /** `prefers-reduced-motion`: no pass may move, blink or flash anything of its own accord. */
  readonly reducedMotion: boolean
}

/** The parts of a RenderInput that a lone terminal does not use. */
export const PLAIN_SCENE: Pick<RenderInput, 'channels' | 'keys' | 'vectors' | 'images' | 'plates' | 'place' | 'drawer'> = {
  channels: ONE_CHANNEL, keys: [], vectors: null, images: [], plates: [], place: { x: 0, y: 0 }, drawer: 0,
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

/** Adds strokes and images to the text. Same size and format. Returns its input when there is nothing to add. */
export interface PicturePass extends Resizable {
  encode(context: PassContext, text: GPUTextureView): GPUTextureView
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
 * Window-sized in device px, rgba16float, linear, premultiplied alpha (0 outside the body, whose shadow macOS draws).
 * Inside the screen rect alpha is 0 and the colour is what the glass reflects: the composite pass adds it on top of
 * the picture and makes the result opaque.
 */
export interface ChassisPass extends Resizable {
  /** For a piece of chassis that is no window, too. */
  resize(plan: ChassisPlan, dpr: number): void
  encode(context: PassContext, screenGlow: GPUTextureView): GPUTextureView
}

/** Draws the drawer with the controls and its shadow over what the chassis pass has drawn, as far as it is out. */
export interface DrawerPass extends Resizable {
  encode(context: PassContext, screenGlow: GPUTextureView, chassis: GPUTextureView): void
}

/**
 * What has burnt into the phosphor. Any size (sampled with normalised coordinates); red holds the strength, 0..1 of
 * default text light.
 */
export interface BurnInPass extends Resizable {
  encode(context: PassContext, light: GPUTextureView): GPUTextureView
}

export interface CompositeInputs {
  readonly phosphor: GPUTextureView
  readonly bloom: GPUTextureView
  readonly chassis: GPUTextureView
  /** See BurnInPass. */
  readonly burnIn: GPUTextureView
}

/** Turns light into a CRT picture (curvature, raster, mask, noise, glass) and puts it into the chassis. */
export interface CompositePass extends Resizable {
  encode(context: PassContext, inputs: CompositeInputs, target: GPUTextureView): void
}

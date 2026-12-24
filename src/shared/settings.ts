/** The four chassis buttons, left to right. */
export const PHOSPHOR_IDS = ['color', 'ice', 'green', 'amber'] as const
export type PhosphorId = (typeof PHOSPHOR_IDS)[number]

export const EFFECT_LEVELS = ['off', 'subtle', 'full'] as const
export type EffectLevel = (typeof EFFECT_LEVELS)[number]

/**
 * Font sizes in CSS px. VT323 has 12.5 font pixels per em, so on a 2x display each step makes one
 * font pixel exactly one device px larger and the letters stay sharp.
 */
export const FONT_SIZES = [12.5, 18.75, 25, 31.25, 37.5, 43.75, 50] as const

export interface Settings {
  readonly phosphor: PhosphorId
  /** Knob 1, 0..1. */
  readonly brightness: number
  /** Knob 2, 0..1. */
  readonly glow: number
  /** Knob 3, 0..1. */
  readonly interference: number
  readonly effects: EffectLevel
  /** One of FONT_SIZES. */
  readonly fontSize: number
  readonly sound: boolean
  readonly bootSequence: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  phosphor: 'amber',
  brightness: 0.65,
  glow: 0.5,
  interference: 0.25,
  effects: 'full',
  fontSize: 25,
  sound: false,
  bootSequence: true,
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const unit = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback

const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback)

const oneOf = <T>(options: readonly T[], value: unknown, fallback: T): T =>
  options.find((option) => option === value) ?? fallback

/** Turns anything read from disk or received over IPC into valid settings. */
export function sanitizeSettings(value: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const raw = isRecord(value) ? value : {}
  return {
    phosphor: oneOf(PHOSPHOR_IDS, raw.phosphor, base.phosphor),
    brightness: unit(raw.brightness, base.brightness),
    glow: unit(raw.glow, base.glow),
    interference: unit(raw.interference, base.interference),
    effects: oneOf(EFFECT_LEVELS, raw.effects, base.effects),
    fontSize: oneOf<number>(FONT_SIZES, raw.fontSize, base.fontSize),
    sound: bool(raw.sound, base.sound),
    bootSequence: bool(raw.bootSequence, base.bootSequence),
  }
}

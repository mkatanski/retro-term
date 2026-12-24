/** Shapes of the director's transients. `age` is seconds since the event began. */

export const WARM_UP_SECONDS = 1.2
export const COLLAPSE_SECONDS = 0.6
/** Power on and off with reduced motion or effects off (FX-08). */
export const FADE_SECONDS = 0.15
export const GLITCH_SECONDS = 0.35
export const FLASH_SECONDS = 0.18
export const WOBBLE_SECONDS = 0.3

export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

const progress = (age: number, from: number, to: number): number => clamp01((age - from) / (to - from))

const smoothstep = (p: number): number => p * p * (3 - 2 * p)

export const warmUpPower = (age: number): number => smoothstep(progress(age, 0, 0.8))

/** Supply voltage overshooting once the tube is nearly warm. */
export const warmUpSurge = (age: number): number => {
  const p = progress(age, 0.6, WARM_UP_SECONDS)
  return p < 1 ? 1 + 0.06 * Math.sin(Math.PI * p) : 1
}

/** One vertical roll that slows to a stop while the hold locks in. A roll of 1 looks the same as 0. */
export function warmUpRoll(age: number): number {
  const p = progress(age, 0.25, 0.85)
  return (1 - p) ** 3 % 1
}

/** 0 full picture, 0.5 a line, 1 a dot. */
export const collapseAt = (age: number): number => 0.5 * progress(age, 0, 0.25) + 0.5 * progress(age, 0.25, 0.5)

export const collapsePower = (age: number): number => 1 - progress(age, 0.4, COLLAPSE_SECONDS)

export const glitchAt = (age: number): number => (age >= 0 && age < GLITCH_SECONDS ? 1 - (age / GLITCH_SECONDS) ** 2 : 0)

export const flashAt = (age: number): number => (age >= 0 && age < FLASH_SECONDS ? (1 - age / FLASH_SECONDS) ** 2 : 0)

/** The dying swing of a degauss coil. */
export function wobbleAt(age: number): number {
  if (age < 0 || age >= WOBBLE_SECONDS) return 0
  const p = age / WOBBLE_SECONDS
  return 0.35 * (1 - p) * Math.abs(Math.sin(3 * Math.PI * p))
}

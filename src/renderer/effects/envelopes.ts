/** Shapes of the director's transients. `age` is seconds since the event began. */

export const WARM_UP_SECONDS = 1.2
export const COLLAPSE_SECONDS = 0.6
/** Power on and off with reduced motion or effects off (FX-08). */
export const FADE_SECONDS = 0.15
export const GLITCH_SECONDS = 0.35
export const FLASH_SECONDS = 0.18
export const WOBBLE_SECONDS = 0.3
export const DEGAUSS_SECONDS = 1.4
export const LAMP_DIP_SECONDS = 0.5
/** The picture falls through its frame once. */
export const ROLL_SECONDS = 0.7
export const SYNC_LOSS_SECONDS = 0.2
/** Opening and closing a screen of the monitor's own: just enough to be felt. */
export const SCREEN_CHANGE_SECONDS = 0.12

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

/** The same once more, when the hold is lost on purpose. */
export const rollAt = (age: number): number => (age > 0 && age < ROLL_SECONDS ? (1 - age / ROLL_SECONDS) ** 3 : 0)

/** 0 full picture, 0.5 a line, 1 a dot. */
export const collapseAt = (age: number): number => 0.5 * progress(age, 0, 0.25) + 0.5 * progress(age, 0.25, 0.5)

export const collapsePower = (age: number): number => 1 - progress(age, 0.4, COLLAPSE_SECONDS)

export const glitchAt = (age: number): number => (age >= 0 && age < GLITCH_SECONDS ? 1 - (age / GLITCH_SECONDS) ** 2 : 0)

export const flashAt = (age: number): number => (age >= 0 && age < FLASH_SECONDS ? (1 - age / FLASH_SECONDS) ** 2 : 0)

/** The dying swing of a coil. Only the first one is strong enough to count as a flash (NFR-08). */
export function wobbleAt(age: number): number {
  if (age < 0 || age >= WOBBLE_SECONDS) return 0
  const p = age / WOBBLE_SECONDS
  return 0.5 * (1 - p) ** 3 * Math.abs(Math.sin(3 * Math.PI * p))
}

/** Field of the degauss coil: all there at once, then it fades with the current, as its resistor heats up. */
export const degaussAt = (age: number, seconds = DEGAUSS_SECONDS): number =>
  age >= 0 && age < seconds ? (1 - age / seconds) ** 2 : 0

/** Degaussing with reduced motion or effects off: down and up again, once (TUBE-04). */
export const dipAt = (age: number): number => (age > 0 && age < FADE_SECONDS ? Math.sin((Math.PI * age) / FADE_SECONDS) : 0)

const LAMP_FALL_SECONDS = 0.05

/** The coil's inrush pulls the supply down, and the lamps with it. */
export function lampDipAt(age: number): number {
  if (age <= 0 || age >= LAMP_DIP_SECONDS) return 0
  return smoothstep(progress(age, 0, LAMP_FALL_SECONDS)) * (1 - progress(age, LAMP_FALL_SECONDS, LAMP_DIP_SECONDS)) ** 2
}

/** What is left of the disturbance while the receiver locks on to another signal. */
export const syncLossAt = (age: number, seconds: number): number => (age >= 0 && age < seconds ? (1 - age / seconds) ** 2 : 0)

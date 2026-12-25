/** Chromium's older field, which the DOM types leave out. */
export interface LegacyWheelDelta {
  readonly wheelDeltaY?: number
}

const LEGACY_PER_NOTCH = 120

/**
 * How many notches of a mouse wheel an amount of scrolling stands for, or null when it comes from a trackpad.
 * The delta itself does not tell, because macOS accelerates it: a slow notch is 4 px, a fast one hundreds. The older
 * field does, 120 for each, up being positive. For a trackpad, which has no notches, it is just -3 times the delta.
 */
export function wheelNotches(delta: number, legacy: number): number | null {
  return legacy === 0 || legacy === -3 * delta ? null : legacy / LEGACY_PER_NOTCH
}
